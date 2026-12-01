package com.wesbos.homehq;

import java.io.File;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/** Lists the images in the photo folder. Pure Java (no android.*); thread-safe. */
public class PhotoStore {
  public static class Photo {
    public final String id;
    public final File file;
    public final long mtime;
    public final String mime;

    Photo(String id, File file, long mtime, String mime) {
      this.id = id;
      this.file = file;
      this.mtime = mtime;
      this.mime = mime;
    }
  }

  /** reason is null, "missing", "no-permission" or "empty". */
  public static class Scan {
    public final List<Photo> photos;
    public final long scannedAt;
    public final String reason;

    Scan(List<Photo> photos, long scannedAt, String reason) {
      this.photos = Collections.unmodifiableList(photos);
      this.scannedAt = scannedAt;
      this.reason = reason;
    }
  }

  private final File dir;
  private Scan last;

  public PhotoStore(File dir) {
    this.dir = dir;
  }

  public synchronized Scan scan() {
    last = doScan();
    return last;
  }

  /** Looks in the last scan, rescans once if absent; null if still absent or the file is gone. */
  public synchronized Photo find(String id) {
    if (id == null) return null;
    Photo p = lookup(last, id);
    if (p == null) p = lookup(scan(), id);
    return p != null && p.file.isFile() ? p : null;
  }

  private static Photo lookup(Scan scan, String id) {
    if (scan == null) return null;
    for (Photo p : scan.photos) {
      if (p.id.equals(id)) return p;
    }
    return null;
  }

  private Scan doScan() {
    long now = System.currentTimeMillis();
    if (!dir.isDirectory()) return new Scan(new ArrayList<Photo>(), now, "missing");
    File[] files = dir.listFiles();
    if (files == null) return new Scan(new ArrayList<Photo>(), now, "no-permission");
    List<Photo> photos = new ArrayList<Photo>();
    for (File f : files) {
      String name = f.getName();
      if (name.startsWith(".") || !f.isFile() || !f.canRead()) continue;
      String mime = mimeOf(name);
      if (mime == null) continue;
      long mtime = f.lastModified();
      photos.add(new Photo(idOf(name, f.length(), mtime), f, mtime, mime));
    }
    Collections.sort(photos, new Comparator<Photo>() {
      public int compare(Photo a, Photo b) {
        if (a.mtime != b.mtime) return a.mtime < b.mtime ? 1 : -1;
        return a.file.getName().compareTo(b.file.getName());
      }
    });
    return new Scan(photos, now, photos.isEmpty() ? "empty" : null);
  }

  static String mimeOf(String name) {
    String n = name.toLowerCase(Locale.ROOT);
    if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
    if (n.endsWith(".png")) return "image/png";
    if (n.endsWith(".webp")) return "image/webp";
    return null;
  }

  static String idOf(String name, long length, long mtime) {
    try {
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      byte[] d = md.digest((name + "|" + length + "|" + mtime).getBytes("UTF-8"));
      StringBuilder sb = new StringBuilder();
      for (int i = 0; i < 8; i++) {
        sb.append(Character.forDigit((d[i] >> 4) & 0xf, 16)).append(Character.forDigit(d[i] & 0xf, 16));
      }
      return sb.toString();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
