package app.safeanchor;

import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Serves the bundled map file with correct byte ranges.
 * Capacitor's built-in Android server answers range requests from byte 0, which breaks PMTiles.
 * The map file is stored uncompressed in the APK (see noCompress in build.gradle) so it can be read at any offset.
 */
public class TileWebViewClient extends BridgeWebViewClient {

    private static final String TILE_PATH = "/tiles/triangle-v1.pmtiles";
    private static final String TILE_ASSET = "public/tiles/triangle-v1.pmtiles";
    private final Bridge bridge;

    public TileWebViewClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (TILE_PATH.equals(url.getPath()) && "localhost".equals(url.getHost())) {
            WebResourceResponse r = serveTiles(request);
            if (r != null) return r;
        }
        return super.shouldInterceptRequest(view, request);
    }

    private WebResourceResponse serveTiles(WebResourceRequest request) {
        String range = null;
        for (Map.Entry<String, String> e : request.getRequestHeaders().entrySet()) {
            if ("range".equalsIgnoreCase(e.getKey())) {
                range = e.getValue();
                break;
            }
        }
        try {
            AssetFileDescriptor fd = bridge.getContext().getAssets().openFd(TILE_ASSET);
            long total = fd.getLength();
            long start = 0;
            long end = total - 1;
            boolean partial = false;
            if (range != null && range.trim().startsWith("bytes=")) {
                String[] p = range.trim().substring(6).split(",")[0].trim().split("-", -1);
                if (p[0].isEmpty()) {
                    start = Math.max(0, total - Long.parseLong(p[1].trim()));
                } else {
                    start = Long.parseLong(p[0].trim());
                    if (p.length > 1 && !p[1].trim().isEmpty()) end = Math.min(Long.parseLong(p[1].trim()), total - 1);
                }
                partial = true;
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Accept-Ranges", "bytes");
            headers.put("Cache-Control", "no-cache");
            if (start >= total || start > end) {
                fd.close();
                headers.put("Content-Range", "bytes */" + total);
                return new WebResourceResponse("application/octet-stream", null, 416, "Range Not Satisfiable", headers, null);
            }
            long length = end - start + 1;
            InputStream in = fd.createInputStream();
            long skipped = 0;
            while (skipped < start) {
                long s = in.skip(start - skipped);
                if (s <= 0) break;
                skipped += s;
            }
            headers.put("Content-Length", String.valueOf(length));
            if (partial) headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
            return new WebResourceResponse(
                "application/octet-stream",
                null,
                partial ? 206 : 200,
                partial ? "Partial Content" : "OK",
                headers,
                new LimitedStream(in, length)
            );
        } catch (IOException | NumberFormatException e) {
            return null;
        }
    }

    private static final class LimitedStream extends FilterInputStream {
        private long left;

        LimitedStream(InputStream in, long left) {
            super(in);
            this.left = left;
        }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int b = super.read();
            if (b >= 0) left--;
            return b;
        }

        @Override
        public int read(byte[] buf, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(buf, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(super.available(), left);
        }
    }
}
