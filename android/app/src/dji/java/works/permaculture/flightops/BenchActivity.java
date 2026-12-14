package works.permaculture.flightops;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.*;
import android.view.*;
import android.widget.*;
import dji.sdk.keyvalue.key.*;
import dji.sdk.keyvalue.value.common.ComponentIndexType;
import dji.sdk.keyvalue.value.product.ProductType;
import dji.v5.manager.KeyManager;
import dji.v5.manager.datacenter.MediaDataCenter;
import dji.v5.manager.interfaces.ICameraStreamManager;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Consumer;
import org.json.*;

/** No aircraft control API. Log callback observations, never substitute zero for absent keys. */
public final class BenchActivity extends Activity implements SurfaceHolder.Callback {
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final ArrayDeque<JSONObject> samples = new ArrayDeque<>();
  private final Map<String, Object> values = new HashMap<>();
  private final Map<String, Long> received = new HashMap<>();
  private AircraftApp app;
  private TextView display;
  private SurfaceView video;
  private Surface attached;
  private final ImageView[] sectors = new ImageView[8];
  private boolean copying;
  private CheckBox collect;
  private int generation = -1;
  private Object owner;
  private boolean foreground;
  private int missing;
  private long lastSample = -1;
  private String surveyId;
  private JSONObject pending;
  private final Runnable tick =
      new Runnable() {
        public void run() {
          sample();
          if (foreground) ui.postDelayed(this, 1000);
        }
      };

  @Override
  public void onCreate(Bundle b) {
    super.onCreate(b);
    app = (AircraftApp) getApplication();
    surveyId = getIntent().getStringExtra("surveyId");
    LinearLayout layout = new LinearLayout(this);
    layout.setOrientation(LinearLayout.VERTICAL);
    layout.setPadding(32, 78, 32, 90);
    layout.setBackgroundColor(Color.rgb(14, 48, 42));
    ScrollView scroll = new ScrollView(this);
    scroll.addView(layout);
    setContentView(scroll);
    TextView title = new TextView(this);
    title.setText(
        "MINI 3   /   BENCH ONLY\n"
            + "Remove propellers. No flight controls.\n"
            + "Connect uses DJI registration services. Logs include GPS. No video is saved.");
    title.setTextColor(Color.WHITE);
    title.setTextSize(17);
    layout.addView(title);
    Button connect = new Button(this);
    connect.setText("Connect read-only");
    connect.setOnClickListener(
        v -> {
          app.start();
          connect.setText("Retry registration");
        });
    layout.addView(connect);
    video = new SurfaceView(this);
    video.getHolder().addCallback(this);
    layout.addView(video, -1, (int) (200 * getResources().getDisplayMetrics().density));
    collect = new CheckBox(this);
    collect.setText(
        "Record directional preview tiles in memory. Yaw is approximate. No obstacle inference.");
    collect.setTextColor(Color.WHITE);
    layout.addView(collect);
    for (int i = 0; i < 8; i++) {
      ImageView tile = new ImageView(this);
      tile.setContentDescription("Aircraft yaw sector " + i * 45 + " degrees");
      sectors[i] = tile;
    }
    LinearLayout row = null;
    for (int i = 0; i < 8; i++) {
      if (i % 4 == 0) {
        row = new LinearLayout(this);
        layout.addView(row);
      }
      LinearLayout col = new LinearLayout(this);
      col.setOrientation(LinearLayout.VERTICAL);
      row.addView(col, new LinearLayout.LayoutParams(0, -2, 1f));
      TextView label = new TextView(this);
      label.setText((i * 45) + "°");
      label.setTextColor(Color.WHITE);
      col.addView(label);
      col.addView(sectors[i], -1, (int) (54 * getResources().getDisplayMetrics().density));
    }
    collect.setOnCheckedChangeListener(
        (v, checked) -> {
          if (!checked) clearTiles();
        });
    display = new TextView(this);
    display.setTextColor(Color.WHITE);
    display.setTextSize(16);
    layout.addView(display);
    Button export = new Button(this);
    export.setText("Export recent observations");
    export.setOnClickListener(v -> export());
    layout.addView(export);
    Button back = new Button(this);
    back.setText("Back to planner");
    back.setOnClickListener(v -> finish());
    layout.addView(back);
  }

  private <T> void listen(DJIKeyInfo<T> key, Consumer<T> accept) {
    final Object token = owner;
    try {
      KeyManager.getInstance()
          .listen(
              KeyTools.createKey(key),
              token,
              true,
              (oldValue, value) ->
                  ui.post(
                      () -> {
                        if (owner == token && generation == app.generation && app.connected)
                          accept.accept(value);
                      }));
    } catch (RuntimeException unavailable) {
      missing++;
    }
  }

  private void put(String key, Object value) {
    if (value == null || (value instanceof Double && !Double.isFinite((Double) value))) {
      values.remove(key);
      received.remove(key);
      return;
    }
    values.put(key, value instanceof Enum<?> ? ((Enum<?>) value).name() : value);
    received.put(key, SystemClock.elapsedRealtime());
  }

  private void subscribe() {
    owner = new Object();
    generation = app.generation;
    missing = 0;
    listen(ProductKey.KeyProductType, x -> put("model", x));
    listen(RemoteControllerKey.KeyRemoteControllerType, x -> put("controller", x));
    listen(FlightControllerKey.KeyFirmwareVersion, x -> put("firmware", x));
    listen(
        FlightControllerKey.KeyAircraftLocation,
        x -> {
          put("lat", x == null ? null : x.getLatitude());
          put("lon", x == null ? null : x.getLongitude());
        });
    listen(FlightControllerKey.KeyAltitude, x -> put("heightM", x));
    listen(
        FlightControllerKey.KeyAircraftAttitude, x -> put("yawDeg", x == null ? null : x.getYaw()));
    listen(GimbalKey.KeyGimbalAttitude, x -> put("pitchDeg", x == null ? null : x.getPitch()));
    listen(FlightControllerKey.KeyIsFlying, x -> put("airborne", x));
    listen(FlightControllerKey.KeyGPSSatelliteCount, x -> put("satellites", x));
    listen(FlightControllerKey.KeyGPSSignalLevel, x -> put("gnss", x));
    listen(FlightControllerKey.KeyIsHomeLocationSet, x -> put("homeSet", x));
    listen(FlightControllerKey.KeyGoHomeHeight, x -> put("rthM", x));
    listen(BatteryKey.KeyChargeRemainingInPercent, x -> put("batteryPct", x));
    listen(CameraKey.KeyCameraMode, x -> put("camera", x));
    listen(CameraKey.KeyIsShootingPhoto, x -> put("shooting", x));
    listen(CameraKey.KeyIsRecording, x -> put("recording", x));
  }

  private void clearTiles() {
    for (ImageView view : sectors) view.setImageDrawable(null);
  }

  private void previewTile(long now) {
    if (!collect.isChecked()
        || copying
        || attached == null
        || !(values.get("yawDeg") instanceof Double)
        || !(values.get("pitchDeg") instanceof Double)
        || now - received.get("yawDeg") > 1500
        || now - received.get("pitchDeg") > 1500
        || Math.abs((Double) values.get("pitchDeg")) > 12) return;
    int index = Math.floorMod((int) Math.round((Double) values.get("yawDeg") / 45.0), 8);
    if (sectors[index].getDrawable() != null) return;
    Object token = owner;
    Bitmap tile = Bitmap.createBitmap(192, 108, Bitmap.Config.ARGB_8888);
    copying = true;
    try {
      PixelCopy.request(
          video,
          tile,
          result -> {
            copying = false;
            if (result == PixelCopy.SUCCESS
                && owner == token
                && app.connected
                && generation == app.generation
                && foreground
                && collect.isChecked()) sectors[index].setImageBitmap(tile);
            else tile.recycle();
          },
          ui);
    } catch (IllegalArgumentException e) {
      copying = false;
      tile.recycle();
    }
  }

  private void detach() {
    if (attached != null) {
      try {
        MediaDataCenter.getInstance().getCameraStreamManager().removeCameraStreamSurface(attached);
      } catch (RuntimeException ignored) {
      }
      attached = null;
    }
  }

  private void release() {
    detach();
    Object token = owner;
    owner = null;
    if (token != null) KeyManager.getInstance().cancelListen(token);
    clearTiles();
    values.clear();
    received.clear();
    generation = -1;
  }

  private void sample() {
    boolean linked = app.registered && app.connected;
    if (owner != null && (!linked || generation != app.generation)) release();
    if (linked && owner == null) subscribe();
    boolean mini = ProductType.DJI_MINI_3.name().equals(values.get("model"));
    Surface surface = video.getHolder().getSurface();
    if (!mini) {
      detach();
      clearTiles();
    }
    if (mini
        && attached == null
        && surface.isValid()
        && video.getWidth() > 0
        && video.getHeight() > 0) {
      try {
        MediaDataCenter.getInstance()
            .getCameraStreamManager()
            .putCameraStreamSurface(
                ComponentIndexType.LEFT_OR_MAIN,
                surface,
                video.getWidth(),
                video.getHeight(),
                ICameraStreamManager.ScaleType.CENTER_INSIDE);
        attached = surface;
      } catch (RuntimeException unavailable) {
        detach();
      }
    }
    long now = SystemClock.elapsedRealtime();
    if (linked && mini) previewTile(now);
    StringBuilder text =
        new StringBuilder(app.status).append(linked ? " · Linked" : " · Disconnected");
    if (linked && !mini) text.append("\nMini 3 identity unconfirmed. Preview disabled.");
    JSONObject ages = new JSONObject();
    try {
      for (String key : received.keySet()) ages.put(key, now - received.get(key));
      if (app.registered && now > lastSample) {
        JSONObject row =
            new JSONObject()
                .put("t", now)
                .put("utcMs", System.currentTimeMillis())
                .put("linked", linked)
                .put("generation", app.generation)
                .put("values", new JSONObject(values))
                .put("ageMs", ages);
        if (samples.size() >= 3600) samples.removeFirst();
        samples.addLast(row);
        lastSample = now;
      }
    } catch (JSONException e) {
      text.append("\nSample unavailable.");
    }
    text.append("\nLast observed · age since callback");
    for (String k :
        new String[] {
          "model",
          "controller",
          "firmware",
          "lat",
          "lon",
          "heightM",
          "yawDeg",
          "pitchDeg",
          "airborne",
          "gnss",
          "satellites",
          "batteryPct",
          "homeSet",
          "rthM",
          "camera",
          "shooting",
          "recording"
        }) {
      text.append("\n").append(k).append("   ").append(values.getOrDefault(k, "—"));
      if (received.containsKey(k))
        text.append("  ·  ").append((now - received.get(k)) / 1000).append("s");
    }
    text.append("\n")
        .append(samples.size())
        .append(" samples · ")
        .append(missing)
        .append(" unavailable subscriptions");
    display.setText(text.toString());
  }

  private void export() {
    if (samples.isEmpty()) {
      toast("No observations yet");
      return;
    }
    try {
      pending =
          new JSONObject()
              .put("schema", "permasurvey.observations/1")
              .put("surveyId", surveyId)
              .put("source", "dji-bench")
              .put("executable", false)
              .put("samples", new JSONArray(samples));
      startActivityForResult(
          new Intent(Intent.ACTION_CREATE_DOCUMENT)
              .addCategory(Intent.CATEGORY_OPENABLE)
              .setType("application/json")
              .putExtra(Intent.EXTRA_TITLE, "observations.json"),
          1);
    } catch (JSONException e) {
      toast("Export failed");
    }
  }

  private void toast(String message) {
    Toast.makeText(this, message, Toast.LENGTH_LONG).show();
  }

  @Override
  public void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    if (result == RESULT_OK && data != null && data.getData() != null && pending != null) {
      try (OutputStream stream = getContentResolver().openOutputStream(data.getData(), "wt")) {
        stream.write(pending.toString().getBytes(StandardCharsets.UTF_8));
        toast("Log saved");
      } catch (Exception error) {
        toast("Could not write log");
      }
    }
    pending = null;
  }

  @Override
  protected void onResume() {
    super.onResume();
    foreground = true;
    ui.post(tick);
  }

  @Override
  protected void onPause() {
    foreground = false;
    ui.removeCallbacks(tick);
    release();
    super.onPause();
  }

  @Override
  public void surfaceCreated(SurfaceHolder holder) {}

  @Override
  public void surfaceChanged(SurfaceHolder holder, int fmt, int w, int h) {
    detach();
  }

  @Override
  public void surfaceDestroyed(SurfaceHolder holder) {
    detach();
  }
}
