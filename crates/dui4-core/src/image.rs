use std::collections::HashMap;

use dui4_gfx::ImageData;

/// Decoded image cache keyed by source path; failed loads are cached as `None` so they are only reported once.
#[derive(Default)]
pub struct ImageCache {
    entries: HashMap<String, Option<ImageData>>,
}

impl ImageCache {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn load(&mut self, src: &str) -> Option<&ImageData> {
        if !self.entries.contains_key(src) {
            let data = decode(src);
            if data.is_none() {
                eprintln!("[dui4] failed to load image: {src}");
            }
            self.entries.insert(src.to_string(), data);
        }
        self.entries.get(src).and_then(|v| v.as_ref())
    }

    pub fn get(&self, src: &str) -> Option<&ImageData> {
        self.entries.get(src).and_then(|v| v.as_ref())
    }
}

fn decode(src: &str) -> Option<ImageData> {
    let img = image::open(src).ok()?;
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();
    Some(ImageData {
        width,
        height,
        pixels: rgba.into_raw(),
    })
}
