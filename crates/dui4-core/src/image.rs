use std::collections::HashMap;
use std::path::{Path, PathBuf};

use base64::Engine;
use dui4_gfx::ImageData;

const PNG_DATA_PREFIX: &str = "data:image/png;base64,";

/// Decoded image cache keyed by source and tint; failed loads are cached as `None` so they are only reported once.
#[derive(Default)]
pub struct ImageCache {
    entries: HashMap<String, HashMap<Option<[u32; 4]>, Option<ImageData>>>,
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

    pub fn load(&mut self, src: &str, tint: Option<[f32; 4]>) -> Option<&ImageData> {
        let key = tint_key(tint);
        let loaded = self
            .entries
            .get(src)
            .is_some_and(|variants| variants.contains_key(&key));
        if !loaded {
            let data = self.decode(src, tint);
            if data.is_none() {
                eprintln!("[dui4] failed to load image: {src}");
            }
            self.entries
                .entry(src.to_string())
                .or_default()
                .insert(key, data);
        }
        self.get(src, tint)
    }

    pub fn get(&self, src: &str, tint: Option<[f32; 4]>) -> Option<&ImageData> {
        let key = tint_key(tint);
        self.entries
            .get(src)
            .and_then(|variants| variants.get(&key))
            .and_then(|data| data.as_ref())
    }

    fn decode(&self, src: &str, tint: Option<[f32; 4]>) -> Option<ImageData> {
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
        let mut pixels = rgba.into_raw();
        if let Some(tint) = tint {
            apply_tint(&mut pixels, tint);
        }
        Some(ImageData {
            width,
            height,
            pixels,
        })
    }
}

fn tint_key(tint: Option<[f32; 4]>) -> Option<[u32; 4]> {
    tint.map(|c| c.map(f32::to_bits))
}

fn png_data(src: &str) -> Option<Vec<u8>> {
    let encoded = src.strip_prefix(PNG_DATA_PREFIX)?;
    base64::engine::general_purpose::STANDARD.decode(encoded).ok()
}

fn apply_tint(pixels: &mut [u8], tint: [f32; 4]) {
    let tint = tint.map(|c| c.clamp(0.0, 1.0));
    for px in pixels.chunks_exact_mut(4) {
        for (channel, factor) in px.iter_mut().zip(tint) {
            *channel = (*channel as f32 * factor).round() as u8;
        }
    }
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
    fn png_data_uri_decodes_and_tints() {
        let src = white_png_data_uri();
        let mut cache = ImageCache::new();
        let plain = cache.load(&src, None).expect("decode png data uri");
        assert_eq!((plain.width, plain.height), (2, 2));
        assert_eq!(&plain.pixels[0..4], &[255, 255, 255, 255]);

        let tint = [0.0, 0.5, 1.0, 0.5];
        let tinted = cache.load(&src, Some(tint)).expect("decode tinted png");
        assert_eq!(&tinted.pixels[0..4], &[0, 128, 255, 128]);
        assert!(cache.get(&src, None).is_some(), "tint variants must stay cached separately");
    }

    #[test]
    fn relative_paths_resolve_against_base_dir() {
        let dir = std::env::temp_dir().join(format!("dui4-image-base-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("assets")).unwrap();
        std::fs::write(dir.join("assets/dot.png"), white_png_bytes()).unwrap();

        let mut cache = ImageCache::new();
        cache.set_base_dir(&dir);
        let data = cache
            .load("assets/dot.png", None)
            .expect("load relative png");
        assert_eq!((data.width, data.height), (2, 2));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
