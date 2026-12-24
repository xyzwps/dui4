//! Host-side HTTP capability for the JS fetch library.
//! Requests run on a small worker pool; completions are queued and pulled by JS on each tick.
//! Wire format is a tiny binary codec shared with `@dui4/fetch` (`npm/fetch/src/codec.ts`).

use std::collections::{HashSet, VecDeque};
use std::io::Read;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;

use ureq::{Agent, AgentBuilder};
use url::Url;

pub const CODEC_VERSION: u32 = 1;
pub const MAX_RESPONSE_BODY: usize = 64 * 1024 * 1024;
const MAX_REQUEST_BODY: usize = 64 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS: u64 = 30_000;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_HEADERS: usize = 1024;
const WORKERS: usize = 4;

const REDIRECT_FOLLOW: u8 = 0;
const REDIRECT_MANUAL: u8 = 1;
const REDIRECT_ERROR: u8 = 2;

const ERROR_NETWORK: u8 = 0;
const ERROR_TIMEOUT: u8 = 1;
const ERROR_TOO_LARGE: u8 = 2;
const ERROR_INVALID_URL: u8 = 3;
const ERROR_REDIRECT: u8 = 4;
const ERROR_TOO_MANY_REDIRECTS: u8 = 5;

#[derive(Debug, Clone)]
struct HttpRequest {
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
    timeout_ms: u64,
    redirect: u8,
    max_redirects: u32,
}

#[derive(Debug)]
struct HttpResponse {
    status: u16,
    status_text: String,
    url: String,
    redirected: bool,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

#[derive(Debug)]
struct HttpError {
    kind: u8,
    message: String,
}

impl HttpError {
    fn new(kind: u8, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }
}

struct Job {
    id: u32,
    request: HttpRequest,
}

struct HttpState {
    next_id: u32,
    cancelled: HashSet<u32>,
    responses: VecDeque<Vec<u8>>,
}

fn state() -> &'static Mutex<HttpState> {
    static STATE: OnceLock<Mutex<HttpState>> = OnceLock::new();
    STATE.get_or_init(|| {
        Mutex::new(HttpState {
            next_id: 1,
            cancelled: HashSet::new(),
            responses: VecDeque::new(),
        })
    })
}

fn agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        AgentBuilder::new()
            .timeout_connect(CONNECT_TIMEOUT)
            .redirects(0)
            .user_agent(concat!("dui4/", env!("CARGO_PKG_VERSION")))
            .build()
    })
}

fn ensure_workers() -> &'static Sender<Job> {
    static TX: OnceLock<Sender<Job>> = OnceLock::new();
    TX.get_or_init(|| {
        let (tx, rx) = mpsc::channel::<Job>();
        let rx = Arc::new(Mutex::new(rx));
        for index in 0..WORKERS {
            let rx = Arc::clone(&rx);
            let _ = thread::Builder::new()
                .name(format!("dui4-http-{index}"))
                .spawn(move || worker_loop(rx));
        }
        tx
    })
}

fn worker_loop(rx: Arc<Mutex<Receiver<Job>>>) {
    loop {
        let job = match rx.lock().unwrap().recv() {
            Ok(job) => job,
            Err(_) => return,
        };
        if is_cancelled(job.id) {
            finish(job.id, encode_error(job.id, ERROR_NETWORK, "aborted"));
            continue;
        }
        let encoded = match execute(&job.request) {
            Ok(response) => encode_response(job.id, &response),
            Err(err) => encode_error(job.id, err.kind, &err.message),
        };
        finish(job.id, encoded);
    }
}

fn finish(id: u32, bytes: Vec<u8>) {
    let mut guard = state().lock().unwrap();
    let cancelled = guard.cancelled.remove(&id);
    if !cancelled {
        guard.responses.push_back(bytes);
        drop(guard);
        crate::notify_main();
    }
}

fn is_cancelled(id: u32) -> bool {
    state().lock().unwrap().cancelled.contains(&id)
}

pub fn start(bytes: &[u8]) -> Result<u32, String> {
    let request = decode_request(bytes)?;
    let tx = ensure_workers();
    let id = {
        let mut guard = state().lock().unwrap();
        let id = guard.next_id;
        guard.next_id = guard.next_id.wrapping_add(1).max(1);
        id
    };
    tx.send(Job { id, request })
        .map_err(|_| "http worker pool is unavailable".to_string())?;
    Ok(id)
}

pub fn abort(id: u32) {
    let mut guard = state().lock().unwrap();
    if guard.responses.iter().any(|bytes| response_id(bytes) == Some(id)) {
        return;
    }
    guard.cancelled.insert(id);
}

pub fn poll() -> Option<Vec<u8>> {
    state().lock().unwrap().responses.pop_front()
}

fn execute(req: &HttpRequest) -> Result<HttpResponse, HttpError> {
    let mut method = req.method.to_ascii_uppercase();
    let mut url = Url::parse(&req.url).map_err(|err| HttpError::new(ERROR_INVALID_URL, err.to_string()))?;
    ensure_http_scheme(&url)?;
    let mut headers = req.headers.clone();
    let mut body = req.body.clone();
    let mut redirects = 0u32;
    let mut redirected = false;
    let timeout = Duration::from_millis(if req.timeout_ms == 0 {
        DEFAULT_TIMEOUT_MS
    } else {
        req.timeout_ms
    });

    loop {
        let mut request = agent().request(&method, url.as_str()).timeout(timeout);
        for (name, value) in &headers {
            request = request.set(name, value);
        }

        let result = if body.is_empty() && matches!(method.as_str(), "GET" | "HEAD" | "DELETE" | "OPTIONS") {
            request.call()
        } else {
            request.send_bytes(&body)
        };
        let resp = match result {
            Ok(resp) => resp,
            Err(ureq::Error::Status(_, resp)) => resp,
            Err(ureq::Error::Transport(transport)) => {
                if is_timeout(&transport) {
                    return Err(HttpError::new(ERROR_TIMEOUT, transport.to_string()));
                }
                return Err(HttpError::new(ERROR_NETWORK, transport.to_string()));
            }
        };

        let status = resp.status();
        if is_redirect_status(status) {
            if let Some(location) = resp.header("location") {
                match req.redirect {
                    REDIRECT_MANUAL => return read_response(resp, url, redirected),
                    REDIRECT_ERROR => {
                        return Err(HttpError::new(ERROR_REDIRECT, "redirect encountered in error mode"));
                    }
                    _ => {
                        if redirects >= req.max_redirects {
                            return Err(HttpError::new(
                                ERROR_TOO_MANY_REDIRECTS,
                                format!("exceeded {} redirects", req.max_redirects),
                            ));
                        }
                        let next = url
                            .join(location)
                            .map_err(|err| HttpError::new(ERROR_INVALID_URL, err.to_string()))?;
                        ensure_http_scheme(&next)?;
                        let rewrite = (matches!(status, 301 | 302) && method == "POST")
                            || (status == 303 && method != "HEAD");
                        if rewrite {
                            method = "GET".to_string();
                            body.clear();
                            headers.retain(|(name, _)| {
                                !name.eq_ignore_ascii_case("content-type")
                                    && !name.eq_ignore_ascii_case("content-length")
                            });
                        }
                        if url.origin() != next.origin() {
                            headers.retain(|(name, _)| {
                                !name.eq_ignore_ascii_case("authorization")
                                    && !name.eq_ignore_ascii_case("cookie")
                                    && !name.eq_ignore_ascii_case("proxy-authorization")
                            });
                        }
                        drain_body(resp);
                        url = next;
                        redirects += 1;
                        redirected = true;
                        continue;
                    }
                }
            }
        }
        return read_response(resp, url, redirected);
    }
}

fn ensure_http_scheme(url: &Url) -> Result<(), HttpError> {
    if matches!(url.scheme(), "http" | "https") {
        Ok(())
    } else {
        Err(HttpError::new(
            ERROR_INVALID_URL,
            format!("unsupported URL scheme: {}", url.scheme()),
        ))
    }
}

fn is_redirect_status(status: u16) -> bool {
    matches!(status, 301 | 302 | 303 | 307 | 308)
}

fn drain_body(resp: ureq::Response) {
    let mut sink = Vec::new();
    let _ = resp.into_reader().take(64 * 1024).read_to_end(&mut sink);
}

fn read_response(resp: ureq::Response, url: Url, redirected: bool) -> Result<HttpResponse, HttpError> {
    let status = resp.status();
    let status_text = resp.status_text().to_string();
    let mut headers = Vec::new();
    let mut seen = HashSet::new();
    for name in resp.headers_names() {
        if !seen.insert(name.clone()) {
            continue;
        }
        for value in resp.all(&name) {
            headers.push((name.clone(), value.to_string()));
        }
    }
    let mut reader = resp.into_reader().take((MAX_RESPONSE_BODY + 1) as u64);
    let mut body = Vec::new();
    reader
        .read_to_end(&mut body)
        .map_err(|err| classify_read_error(err))?;
    if body.len() > MAX_RESPONSE_BODY {
        return Err(HttpError::new(
            ERROR_TOO_LARGE,
            format!("response body exceeds {} bytes", MAX_RESPONSE_BODY),
        ));
    }
    Ok(HttpResponse {
        status,
        status_text,
        url: url.to_string(),
        redirected,
        headers,
        body,
    })
}

fn classify_read_error(err: std::io::Error) -> HttpError {
    if matches!(
        err.kind(),
        std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock
    ) {
        return HttpError::new(ERROR_TIMEOUT, err.to_string());
    }
    if err.to_string().to_ascii_lowercase().contains("timed out") {
        return HttpError::new(ERROR_TIMEOUT, err.to_string());
    }
    HttpError::new(ERROR_NETWORK, err.to_string())
}

fn is_timeout(transport: &ureq::Transport) -> bool {
    use std::error::Error;
    let mut current: Option<&(dyn Error + 'static)> = Some(transport);
    while let Some(err) = current {
        if let Some(io) = err.downcast_ref::<std::io::Error>() {
            if matches!(
                io.kind(),
                std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock
            ) {
                return true;
            }
        }
        let message = err.to_string().to_ascii_lowercase();
        if message.contains("timed out") || message.contains("timeout") {
            return true;
        }
        current = err.source();
    }
    false
}

// ---------- URL parsing for the JS URL class ----------

pub fn parse_url(input: &str, base: &str) -> Result<String, String> {
    let parsed = if base.is_empty() {
        Url::parse(input)
    } else {
        let base_url = Url::parse(base).map_err(|err| err.to_string())?;
        base_url.join(input)
    }
    .map_err(|err| err.to_string())?;
    let hostname = parsed.host_str().unwrap_or("").to_string();
    let host = match parsed.port() {
        Some(port) => format!("{hostname}:{port}"),
        None => hostname.clone(),
    };
    let origin = parsed.origin().ascii_serialization();
    let value = serde_json::json!({
        "href": parsed.as_str(),
        "protocol": format!("{}:", parsed.scheme()),
        "username": parsed.username(),
        "password": parsed.password().unwrap_or(""),
        "host": host,
        "hostname": hostname,
        "port": parsed.port().map(|port| port.to_string()).unwrap_or_default(),
        "pathname": parsed.path(),
        "search": parsed.query().map(|query| format!("?{query}")).unwrap_or_default(),
        "hash": parsed.fragment().map(|fragment| format!("#{fragment}")).unwrap_or_default(),
        "origin": origin,
    });
    Ok(value.to_string())
}

// ---------- Binary codec ----------

fn put_varint(out: &mut Vec<u8>, mut value: u64) {
    while value >= 0x80 {
        out.push(((value & 0x7f) as u8) | 0x80);
        value >>= 7;
    }
    out.push(value as u8);
}

fn put_str(out: &mut Vec<u8>, value: &str) {
    put_varint(out, value.len() as u64);
    out.extend_from_slice(value.as_bytes());
}

fn put_bytes(out: &mut Vec<u8>, value: &[u8]) {
    put_varint(out, value.len() as u64);
    out.extend_from_slice(value);
}

struct Cursor<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Cursor<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, pos: 0 }
    }

    fn u8(&mut self) -> Result<u8, String> {
        let value = *self.bytes.get(self.pos).ok_or_else(|| "request truncated".to_string())?;
        self.pos += 1;
        Ok(value)
    }

    fn varint(&mut self) -> Result<u64, String> {
        let mut result = 0u64;
        let mut shift = 0u32;
        loop {
            let byte = self.u8()?;
            result |= ((byte & 0x7f) as u64) << shift;
            if byte & 0x80 == 0 {
                return Ok(result);
            }
            shift += 7;
            if shift > 63 {
                return Err("varint too long".to_string());
            }
        }
    }

    fn len(&mut self) -> Result<usize, String> {
        let value = self.varint()?;
        usize::try_from(value).map_err(|_| "length out of range".to_string())
    }

    fn str(&mut self) -> Result<String, String> {
        let len = self.len()?;
        let end = self.pos.checked_add(len).ok_or_else(|| "request truncated".to_string())?;
        let slice = self.bytes.get(self.pos..end).ok_or_else(|| "request truncated".to_string())?;
        self.pos = end;
        String::from_utf8(slice.to_vec()).map_err(|err| err.to_string())
    }

    fn bytes(&mut self, limit: usize) -> Result<Vec<u8>, String> {
        let len = self.len()?;
        if len > limit {
            return Err(format!("field exceeds {limit} bytes"));
        }
        let end = self.pos.checked_add(len).ok_or_else(|| "request truncated".to_string())?;
        let slice = self.bytes.get(self.pos..end).ok_or_else(|| "request truncated".to_string())?;
        self.pos = end;
        Ok(slice.to_vec())
    }

    fn finish(&self) -> Result<(), String> {
        if self.pos == self.bytes.len() {
            Ok(())
        } else {
            Err(format!("{} trailing bytes", self.bytes.len() - self.pos))
        }
    }
}

fn decode_request(bytes: &[u8]) -> Result<HttpRequest, String> {
    let mut cursor = Cursor::new(bytes);
    let version = cursor.varint()?;
    if version != CODEC_VERSION as u64 {
        return Err(format!("unsupported codec version: {version}"));
    }
    let method = cursor.str()?;
    let url = cursor.str()?;
    let header_count = cursor.len()?;
    if header_count > MAX_HEADERS {
        return Err(format!("too many headers: {header_count}"));
    }
    let mut headers = Vec::with_capacity(header_count);
    for _ in 0..header_count {
        let name = cursor.str()?;
        let value = cursor.str()?;
        headers.push((name, value));
    }
    let body = cursor.bytes(MAX_REQUEST_BODY)?;
    let timeout_ms = cursor.varint()?;
    let redirect = cursor.u8()?;
    if redirect > REDIRECT_ERROR {
        return Err(format!("invalid redirect mode: {redirect}"));
    }
    let max_redirects = cursor.len()? as u32;
    cursor.finish()?;
    Ok(HttpRequest {
        method,
        url,
        headers,
        body,
        timeout_ms,
        redirect,
        max_redirects,
    })
}

fn encode_response(id: u32, response: &HttpResponse) -> Vec<u8> {
    let mut out = Vec::new();
    put_varint(&mut out, CODEC_VERSION as u64);
    put_varint(&mut out, id as u64);
    out.push(0);
    put_varint(&mut out, response.status as u64);
    put_str(&mut out, &response.status_text);
    put_str(&mut out, &response.url);
    out.push(if response.redirected { 1 } else { 0 });
    put_varint(&mut out, response.headers.len() as u64);
    for (name, value) in &response.headers {
        put_str(&mut out, name);
        put_str(&mut out, value);
    }
    put_bytes(&mut out, &response.body);
    out
}

fn encode_error(id: u32, kind: u8, message: &str) -> Vec<u8> {
    let mut out = Vec::new();
    put_varint(&mut out, CODEC_VERSION as u64);
    put_varint(&mut out, id as u64);
    out.push(1);
    out.push(kind);
    put_str(&mut out, message);
    out
}

fn response_id(bytes: &[u8]) -> Option<u32> {
    let mut cursor = Cursor::new(bytes);
    cursor.varint().ok()?;
    u32::try_from(cursor.varint().ok()?).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    static TEST_LOCK: Mutex<()> = Mutex::new(());

    fn lock() -> std::sync::MutexGuard<'static, ()> {
        TEST_LOCK.lock().unwrap_or_else(|err| err.into_inner())
    }

    fn encode_request(request: &HttpRequest) -> Vec<u8> {
        let mut out = Vec::new();
        put_varint(&mut out, CODEC_VERSION as u64);
        put_str(&mut out, &request.method);
        put_str(&mut out, &request.url);
        put_varint(&mut out, request.headers.len() as u64);
        for (name, value) in &request.headers {
            put_str(&mut out, name);
            put_str(&mut out, value);
        }
        put_bytes(&mut out, &request.body);
        put_varint(&mut out, request.timeout_ms);
        out.push(request.redirect);
        put_varint(&mut out, request.max_redirects as u64);
        out
    }

    fn decode_server_response(bytes: &[u8]) -> (u32, ResponseView) {
        let mut cursor = Cursor::new(bytes);
        assert_eq!(cursor.varint().unwrap(), CODEC_VERSION as u64);
        let id = cursor.varint().unwrap() as u32;
        let kind = cursor.u8().unwrap();
        if kind == 0 {
            let status = cursor.varint().unwrap() as u16;
            let status_text = cursor.str().unwrap();
            let url = cursor.str().unwrap();
            let redirected = cursor.u8().unwrap() == 1;
            let count = cursor.len().unwrap();
            let mut headers = Vec::new();
            for _ in 0..count {
                headers.push((cursor.str().unwrap(), cursor.str().unwrap()));
            }
            let body = cursor.bytes(MAX_RESPONSE_BODY).unwrap();
            cursor.finish().unwrap();
            (
                id,
                ResponseView::Ok(HttpResponse {
                    status,
                    status_text,
                    url,
                    redirected,
                    headers,
                    body,
                }),
            )
        } else {
            let error_kind = cursor.u8().unwrap();
            let message = cursor.str().unwrap();
            cursor.finish().unwrap();
            (id, ResponseView::Err(error_kind, message))
        }
    }

    #[derive(Debug)]
    enum ResponseView {
        Ok(HttpResponse),
        Err(u8, String),
    }

    fn serve_once(handler: impl FnOnce(&str, &[u8]) -> Vec<u8> + Send + 'static) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request_line = String::new();
            reader.read_line(&mut request_line).unwrap();
            let mut headers = String::new();
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                if line == "\r\n" || line.is_empty() {
                    break;
                }
                headers.push_str(&line);
            }
            let mut content_length = 0usize;
            for line in headers.lines() {
                if let Some((name, value)) = line.split_once(':') {
                    if name.eq_ignore_ascii_case("content-length") {
                        content_length = value.trim().parse().unwrap_or(0);
                    }
                }
            }
            let mut body = vec![0u8; content_length];
            if content_length > 0 {
                reader.read_exact(&mut body).unwrap();
            }
            let head = format!("{request_line}{headers}\r\n");
            let response = handler(&head, &body);
            let mut stream = stream;
            stream.write_all(&response).unwrap();
        });
        format!("http://{addr}/")
    }

    fn run(request: HttpRequest) -> ResponseView {
        let id = start(&encode_request(&request)).unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        loop {
            if let Some(bytes) = poll() {
                let (got, view) = decode_server_response(&bytes);
                assert_eq!(got, id);
                return view;
            }
            assert!(std::time::Instant::now() < deadline, "http request timed out in test");
            thread::sleep(Duration::from_millis(5));
        }
    }

    fn get_request(url: String) -> HttpRequest {
        HttpRequest {
            method: "GET".into(),
            url,
            headers: Vec::new(),
            body: Vec::new(),
            timeout_ms: 5_000,
            redirect: REDIRECT_FOLLOW,
            max_redirects: 5,
        }
    }

    #[test]
    fn get_keeps_duplicate_headers_and_body() {
        let _guard = lock();
        let url = serve_once(|_, _| {
            b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nSet-Cookie: a=1\r\nSet-Cookie: b=2\r\nContent-Length: 5\r\nConnection: close\r\n\r\nhello".to_vec()
        });
        let ResponseView::Ok(response) = run(get_request(url)) else {
            panic!("expected response");
        };
        assert_eq!(response.status, 200);
        assert_eq!(response.body, b"hello");
        let cookies: Vec<&str> = response
            .headers
            .iter()
            .filter(|(name, _)| name == "set-cookie")
            .map(|(_, value)| value.as_str())
            .collect();
        assert_eq!(cookies, vec!["a=1", "b=2"]);
    }

    #[test]
    fn post_sends_body_and_headers() {
        let _guard = lock();
        let url = serve_once(|head, body| {
            let lower = head.to_ascii_lowercase();
            assert!(lower.contains("x-test: yes"));
            assert_eq!(body, b"payload");
            b"HTTP/1.1 201 Created\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".to_vec()
        });
        let mut request = get_request(url);
        request.method = "POST".into();
        request.body = b"payload".to_vec();
        request.headers.push(("X-Test".into(), "yes".into()));
        let ResponseView::Ok(response) = run(request) else {
            panic!("expected response");
        };
        assert_eq!(response.status, 201);
        assert_eq!(response.body, b"ok");
    }

    #[test]
    fn follows_redirect_and_rewrites_post_to_get() {
        let _guard = lock();
        let target = serve_once(|head, body| {
            assert!(head.starts_with("GET /final"));
            assert!(body.is_empty());
            b"HTTP/1.1 200 OK\r\nContent-Length: 4\r\nConnection: close\r\n\r\ndone".to_vec()
        });
        let location = format!("{target}final");
        let location_for_server = location.clone();
        let redirect_url = serve_once(move |_, _| {
            format!(
                "HTTP/1.1 302 Found\r\nLocation: {location_for_server}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            )
            .into_bytes()
        });
        let mut request = get_request(redirect_url);
        request.method = "POST".into();
        request.body = b"payload".to_vec();
        let view = run(request);
        let ResponseView::Ok(response) = view else {
            panic!("expected response, got {view:?}");
        };
        assert_eq!(response.status, 200);
        assert!(response.redirected);
        assert_eq!(response.url, location);
    }

    #[test]
    fn manual_redirect_returns_3xx_and_error_mode_fails() {
        let _guard = lock();
        let make_redirect = || {
            let url = serve_once(|_, _| {
                b"HTTP/1.1 302 Found\r\nLocation: /next\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                    .to_vec()
            });
            let mut request = get_request(url);
            request.redirect = REDIRECT_MANUAL;
            run(request)
        };
        let ResponseView::Ok(response) = make_redirect() else {
            panic!("expected response");
        };
        assert_eq!(response.status, 302);
        assert!(!response.redirected);

        let url = serve_once(|_, _| {
            b"HTTP/1.1 302 Found\r\nLocation: /next\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                .to_vec()
        });
        let mut request = get_request(url);
        request.redirect = REDIRECT_ERROR;
        let ResponseView::Err(kind, message) = run(request) else {
            panic!("expected redirect error");
        };
        assert_eq!(kind, ERROR_REDIRECT);
        assert!(!message.is_empty());
    }

    #[test]
    fn times_out_slow_response() {
        let _guard = lock();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            thread::sleep(Duration::from_millis(500));
            drop(stream);
        });
        let mut request = get_request(format!("http://{addr}/"));
        request.timeout_ms = 50;
        let ResponseView::Err(kind, message) = run(request) else {
            panic!("expected timeout error");
        };
        assert_eq!(kind, ERROR_TIMEOUT);
        assert!(!message.is_empty());
    }

    #[test]
    fn parses_url_with_base() {
        let parsed: serde_json::Value =
            serde_json::from_str(&parse_url("../a?x=1#h", "https://example.com/dir/b").unwrap())
                .unwrap();
        assert_eq!(parsed["href"], "https://example.com/a?x=1#h");
        assert_eq!(parsed["protocol"], "https:");
        assert_eq!(parsed["host"], "example.com");
        assert_eq!(parsed["pathname"], "/a");
        assert_eq!(parsed["search"], "?x=1");
        assert_eq!(parsed["hash"], "#h");
        assert!(parse_url("::bad", "").is_err());
    }

    #[test]
    fn abort_discards_pending_result() {
        let _guard = lock();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buf = [0u8; 1024];
            let _ = stream.read(&mut buf);
            thread::sleep(Duration::from_millis(80));
            let _ = stream.write_all(
                b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok",
            );
        });
        let request = get_request(format!("http://{addr}/"));
        let id = start(&encode_request(&request)).unwrap();
        abort(id);
        thread::sleep(Duration::from_millis(200));
        if let Some(bytes) = poll() {
            assert_ne!(response_id(&bytes), Some(id));
        }
    }
}
