//! The clipboard image as a PNG, made in Rust. The clipboard plugin gives the raw pixels to the page as a list of
//! numbers, which is slow for a big screenshot. Here the page gets a PNG data URL. arboard (in the clipboard plugin)
//! reads the clipboard on Windows, macOS and Linux.

use base64::Engine;
use tauri_plugin_clipboard_manager::ClipboardExt;

/// The clipboard image as a PNG data URL. None: no image on the clipboard.
#[tauri::command]
pub async fn clipboard_image_png(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let Ok(image) = app.clipboard().read_image() else {
        return Ok(None);
    };
    let png = encode_png(image.rgba(), image.width(), image.height())?;
    Ok(Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(png)
    )))
}

/// RGBA pixels, 8 bits a channel, to a PNG. Fast compression: a paste must not wait for a smaller file.
fn encode_png(rgba: &[u8], width: u32, height: u32) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header().map_err(|error| error.to_string())?;
    writer
        .write_image_data(rgba)
        .map_err(|error| error.to_string())?;
    writer.finish().map_err(|error| error.to_string())?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::encode_png;

    #[test]
    fn encode_png_round_trip() {
        let rgba: Vec<u8> = (0..2 * 3 * 4).map(|value| value as u8).collect();
        let png = encode_png(&rgba, 2, 3).unwrap();
        let mut reader = png::Decoder::new(std::io::Cursor::new(png))
            .read_info()
            .unwrap();
        let mut pixels = vec![0; reader.output_buffer_size().unwrap()];
        let info = reader.next_frame(&mut pixels).unwrap();
        assert_eq!((info.width, info.height), (2, 3));
        assert_eq!(pixels, rgba);
    }

    #[test]
    fn encode_png_rejects_a_wrong_size() {
        assert!(encode_png(&[0; 4], 2, 2).is_err());
    }
}
