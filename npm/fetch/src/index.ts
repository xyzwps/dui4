// @dui4/fetch: WHATWG-style fetch built on the dui4 host HTTP capability (buffered bodies).

export { AbortController, AbortSignal, abortError, type AbortEvent } from "./abort";
export { Blob, File, blobPartToBytes, type BlobPart } from "./blob";
export { Body, decodeUtf8, extractBody, type BodyInit, type ExtractedBody } from "./body";
export { DOMException } from "./dom-exception";
export { fetch, type FetchInput } from "./fetch";
export { FormData, encodeMultipart, type FormDataValue, type MultipartBody } from "./form-data";
export { Headers, type HeadersInit } from "./headers";
export {
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_TIMEOUT_MS,
  Request,
  type RequestInfo,
  type RequestInit,
  type RequestRedirect,
} from "./request";
export { Response, type HostResponseMeta, type ResponseInit } from "./response";
export { URL, URLSearchParams, type URLSearchParamsInit } from "./url";

import { AbortController, AbortSignal } from "./abort";
import { Blob, File } from "./blob";
import { DOMException } from "./dom-exception";
import { fetch } from "./fetch";
import { FormData } from "./form-data";
import { Headers } from "./headers";
import { Request } from "./request";
import { Response } from "./response";
import { URL, URLSearchParams } from "./url";

export function installFetch(target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>): void {
  const globals: Record<string, unknown> = {
    fetch,
    Headers,
    Request,
    Response,
    AbortController,
    AbortSignal,
    DOMException,
    URL,
    URLSearchParams,
    Blob,
    File,
    FormData,
  };
  for (const [name, value] of Object.entries(globals)) {
    if (target[name] === undefined) target[name] = value;
  }
}
