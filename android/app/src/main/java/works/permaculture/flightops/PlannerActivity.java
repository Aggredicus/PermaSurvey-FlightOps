package works.permaculture.flightops;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** Local WebView. Neither online documents nor arbitrary local files can reach the bridge. */
public final class PlannerActivity extends Activity {
  private static final String ORIGIN = "https://flightops.invalid";
  private WebView web;
  private ValueCallback<Uri[]> picker;
  private GeolocationPermissions.Callback geo;
  private String geoOrigin;
  private String pending;
  private static final int PICK = 1, SAVE = 2, LOCATE = 3;

  @Override
  public void onCreate(Bundle b) {
    super.onCreate(b);
    web = new WebView(this);
    setContentView(web);
    web.setOnApplyWindowInsetsListener(
        (v, i) -> {
          v.setPadding(
              i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(),
              i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
          return i.consumeSystemWindowInsets();
        });
    WebSettings settings = web.getSettings();
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setDomStorageEnabled(true);
    settings.setJavaScriptEnabled(true);
    settings.setGeolocationEnabled(true);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    web.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (r.hasGesture()
                && r.isForMainFrame()
                && "https".equals(u.getScheme())
                && "github.com".equals(u.getHost())) {
              try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
              } catch (android.content.ActivityNotFoundException ignored) {
                toast("Browser unavailable");
              }
            }
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            Uri u = req.getUrl();
            String p = u.getPath();
            if ("https".equals(u.getScheme())
                && "flightops.invalid".equals(u.getAuthority())
                && p != null
                && p.matches("/(index[.]html|assets/[a-zA-Z0-9_-]+[.](js|css))")) {
              String type =
                  p.endsWith(".js")
                      ? "application/javascript"
                      : p.endsWith(".css") ? "text/css" : "text/html";
              try {
                return new WebResourceResponse(type, "utf-8", getAssets().open(p.substring(1)));
              } catch (IOException ignored) {
              }
            }
            return new WebResourceResponse("text/plain", "utf-8", null);
          }
        });
    web.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public boolean onShowFileChooser(
              WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (picker != null) picker.onReceiveValue(null);
            picker = cb;
            startActivityForResult(
                new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .putExtra(
                        Intent.EXTRA_ALLOW_MULTIPLE,
                        params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE)
                    .setType(
                        params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE
                            ? "image/jpeg"
                            : "*/*"),
                PICK);
            return true;
          }

          @Override
          public void onGeolocationPermissionsShowPrompt(
              String origin, GeolocationPermissions.Callback cb) {
            if (!ORIGIN.equals(origin) || geo != null) {
              cb.invoke(origin, false, false);
              return;
            }
            geo = cb;
            geoOrigin = origin;
            requestPermissions(
                new String[] {
                  Manifest.permission.ACCESS_FINE_LOCATION,
                  Manifest.permission.ACCESS_COARSE_LOCATION
                },
                LOCATE);
          }
        });
    web.addJavascriptInterface(new Files(), "FlightOpsDevice");
    web.loadUrl(ORIGIN + "/index.html");
  }

  private void toast(String s) {
    Toast.makeText(this, s, Toast.LENGTH_LONG).show();
  }

  public final class Files {
    @JavascriptInterface
    public void save(String name, String body) {
      if (name == null
          || body == null
          || body.length() > 8000000
          || !name.matches("[a-zA-Z0-9_.-]{1,150}")) return;
      runOnUiThread(
          () -> {
            if (pending != null) {
              toast("Finish the current export first");
              return;
            }
            pending = body;
            startActivityForResult(
                new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(name.endsWith(".md") ? "text/markdown" : "application/json")
                    .putExtra(Intent.EXTRA_TITLE, name),
                SAVE);
          });
    }

    @JavascriptInterface
    public boolean hasBench() {
      return BenchLink.available();
    }

    @JavascriptInterface
    public void bench(String surveyId) {
      if (surveyId != null && surveyId.matches("[a-zA-Z0-9_-]{1,80}"))
        runOnUiThread(() -> BenchLink.open(PlannerActivity.this, surveyId));
    }
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
    super.onRequestPermissionsResult(code, permissions, grants);
    if (code == LOCATE && geo != null) {
      geo.invoke(
          geoOrigin,
          checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
              == PackageManager.PERMISSION_GRANTED,
          false);
      geo = null;
    }
  }

  @Override
  public void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (uri != null && !"content".equals(uri.getScheme())) uri = null;
    if (request == PICK && picker != null) {
      java.util.ArrayList<Uri> chosen = new java.util.ArrayList<>();
      if (result == RESULT_OK && data != null && data.getClipData() != null) {
        for (int i = 0; i < data.getClipData().getItemCount(); i++) {
          Uri item = data.getClipData().getItemAt(i).getUri();
          if (item != null && "content".equals(item.getScheme())) chosen.add(item);
        }
      } else if (uri != null) chosen.add(uri);
      picker.onReceiveValue(chosen.isEmpty() ? null : chosen.toArray(new Uri[0]));
      picker = null;
    }
    if (request == SAVE) {
      String payload = pending;
      pending = null;
      if (uri != null && payload != null) {
        try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
          if (os == null) throw new IOException();
          os.write(payload.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | SecurityException ex) {
          toast("Export failed. Choose another location.");
          return;
        }
        toast("File saved");
      } else toast("Export canceled");
    }
  }

  @Override
  protected void onDestroy() {
    web.removeJavascriptInterface("FlightOpsDevice");
    web.destroy();
    super.onDestroy();
  }
}
