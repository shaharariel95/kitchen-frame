package com.wesbos.homehq;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Photos for the 1280x800 kitchen screen. Phone photos (12 MP and more) are decoded at a reduced
 * size so the 1 GB frame doesn't run out of memory, turned upright from their EXIF orientation,
 * and sent as JPEG. Also reads when a photo was taken. Any failure returns null / 0 and the
 * caller falls back to the original file.
 */
final class PhotoPrep {
  private static final String TAG = "HomeHQ";
  private static final int MAX_SIDE = 1600;
  private static final Map<String, Long> TAKEN = new HashMap<>();

  private PhotoPrep() {}

  static byte[] forScreen(File file) {
    try {
      BitmapFactory.Options bounds = new BitmapFactory.Options();
      bounds.inJustDecodeBounds = true;
      BitmapFactory.decodeFile(file.getPath(), bounds);
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
      int rotation = rotation(file);
      boolean small = Math.max(bounds.outWidth, bounds.outHeight) <= MAX_SIDE;
      if (small && rotation == 0) return null; // already fine: send the original file
      BitmapFactory.Options opts = new BitmapFactory.Options();
      opts.inSampleSize = 1;
      while (Math.max(bounds.outWidth, bounds.outHeight) / (opts.inSampleSize * 2) >= MAX_SIDE) opts.inSampleSize *= 2;
      Bitmap bmp = BitmapFactory.decodeFile(file.getPath(), opts);
      if (bmp == null) return null;
      if (rotation != 0) {
        Matrix m = new Matrix();
        m.postRotate(rotation);
        Bitmap turned = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
        if (turned != bmp) bmp.recycle();
        bmp = turned;
      }
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      bmp.compress(Bitmap.CompressFormat.JPEG, 85, out);
      bmp.recycle();
      return out.toByteArray();
    } catch (Throwable t) { // includes OutOfMemoryError
      Log.w(TAG, "Could not prepare photo " + file.getName(), t);
      return null;
    }
  }

  private static int rotation(File file) {
    try {
      int o = new ExifInterface(file.getPath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
      return o == ExifInterface.ORIENTATION_ROTATE_90 ? 90 : o == ExifInterface.ORIENTATION_ROTATE_180 ? 180
          : o == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0;
    } catch (Exception e) {
      return 0;
    }
  }

  /** When the photo was taken, from EXIF (epoch ms, local time), or 0. Cached per file version. */
  static synchronized long taken(File file) {
    String key = file.getPath() + "|" + file.lastModified();
    Long hit = TAKEN.get(key);
    if (hit != null) return hit;
    long t = 0;
    try {
      ExifInterface exif = new ExifInterface(file.getPath());
      String s = exif.getAttribute("DateTimeOriginal");
      if (s == null) s = exif.getAttribute(ExifInterface.TAG_DATETIME);
      if (s != null) t = new SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.ROOT).parse(s.trim()).getTime();
    } catch (Exception e) {
      t = 0;
    }
    if (TAKEN.size() > 2000) TAKEN.clear();
    TAKEN.put(key, t);
    return t;
  }
}
