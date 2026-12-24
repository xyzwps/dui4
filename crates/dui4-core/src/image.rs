use std::collections::HashMap;
use std::path::{Path, PathBuf};

use base64::Engine;
use dui4_gfx::ImageData;

const PNG_DATA_PREFIX: &str = "data:image/png;base64,";

/// Decoded image cache keyed by source; failed loads are cached as `None` so they are only reported once.
#[derive(Default)]
pub struct ImageCache {
    entries: HashMap<String, Option<ImageData>>,
    base_dir: Option<PathBuf>,
}

impl ImageCache {
    pub fn new() -> Self {
        Self::default()
    }

    /// Resolve relative image file paths against this directory.
    pub fn set_base_dir(&mut self, dir: impl Into<PathBuf>) {
        let dir = Some(dir.into());
        if self.base_dir != dir {
            self.base_dir = dir;
            self.entries.clear();
        }
    }

    pub fn base_dir(&self) -> Option<&Path> {
        self.base_dir.as_deref()
    }

    pub fn load(&mut self, src: &str) -> Option<&ImageData> {
        if !self.entries.contains_key(src) {
            let data = self.decode(src);
            if data.is_none() {
                eprintln!("[dui4] failed to load image: {src}");
            }
            self.entries.insert(src.to_string(), data);
        }
        self.get(src)
    }

    pub fn get(&self, src: &str) -> Option<&ImageData> {
        self.entries.get(src).and_then(|data| data.as_ref())
    }

    fn decode(&self, src: &str) -> Option<ImageData> {
        let rgba = if let Some(bytes) = png_data(src) {
            image::load_from_memory(&bytes).ok()?.to_rgba8()
        } else {
            let path = match &self.base_dir {
                Some(base) if Path::new(src).is_relative() => base.join(src),
                _ => PathBuf::from(src),
            };
            image::open(&path).ok()?.to_rgba8()
        };
        let (width, height) = rgba.dimensions();
        Some(ImageData {
            width,
            height,
            pixels: rgba.into_raw(),
        })
    }
}

fn png_data(src: &str) -> Option<Vec<u8>> {
    let encoded = src.strip_prefix(PNG_DATA_PREFIX)?;
    base64::engine::general_purpose::STANDARD.decode(encoded).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn white_png_bytes() -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(2, 2, image::Rgba([255, 255, 255, 255]));
        let mut cursor = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut cursor, image::ImageFormat::Png)
            .unwrap();
        cursor.into_inner()
    }

    fn white_png_data_uri() -> String {
        format!(
            "{PNG_DATA_PREFIX}{}",
            base64::engine::general_purpose::STANDARD.encode(white_png_bytes())
        )
    }

    #[test]
    fn png_data_uri_decodes() {
        let src = white_png_data_uri();
        let mut cache = ImageCache::new();
        let data = cache.load(&src).expect("decode png data uri");
        assert_eq!((data.width, data.height), (2, 2));
        assert_eq!(&data.pixels[0..4], &[255, 255, 255, 255]);
    }

    #[test]
    fn relative_paths_resolve_against_base_dir() {
        let dir = std::env::temp_dir().join(format!("dui4-image-base-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("assets")).unwrap();
        std::fs::write(dir.join("assets/dot.png"), white_png_bytes()).unwrap();

        let mut cache = ImageCache::new();
        cache.set_base_dir(&dir);
        let data = cache.load("assets/dot.png").expect("load relative png");
        assert_eq!((data.width, data.height), (2, 2));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
