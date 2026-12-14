package works.permaculture.flightops;

import android.app.Application;
import android.content.Context;
import android.content.pm.PackageManager;
import dji.open.pilot.client.manager.ServerState;
import dji.v5.common.error.IDJIError;
import dji.v5.common.register.DJISDKInitEvent;
import dji.v5.manager.SDKManager;
import dji.v5.manager.interfaces.SDKManagerCallback;

public final class AircraftApp extends Application implements SDKManagerCallback {
  volatile String status = "Offline. Connect only for a stationary bench test.";
  volatile boolean connected, registered;
  volatile int generation;
  private boolean started, ready;

  @Override
  protected void attachBaseContext(Context base) {
    super.attachBaseContext(base);
    com.cySdkyc.clx.Helper.install(this);
  }

  synchronized void start() {
    try {
      String key =
          getPackageManager()
              .getApplicationInfo(getPackageName(), PackageManager.GET_META_DATA)
              .metaData
              .getString("com.dji.sdk.API_KEY");
      if (key == null || "unconfigured".equals(key)) {
        status = "No DJI app key. Build locally with the registered package key.";
        return;
      }
      if (!started) {
        status = "Initializing DJI SDK";
        started = true;
        SDKManager.getInstance().init(this, this);
      } else if (ready && !registered) SDKManager.getInstance().registerApp();
    } catch (Exception | LinkageError e) {
      status = "Initialization failed · " + e.getClass().getSimpleName();
      started = false;
    }
  }

  @Override
  public synchronized void onInitProcess(DJISDKInitEvent event, int progress) {
    if (event == DJISDKInitEvent.INITIALIZE_COMPLETE && !ready) {
      ready = true;
      status = "Registering";
      SDKManager.getInstance().registerApp();
    }
  }

  @Override
  public void onRegisterSuccess() {
    registered = true;
    status = "SDK registered";
  }

  @Override
  public void onRegisterFailure(IDJIError e) {
    registered = false;
    status = "Registration failed · " + e.errorCode();
  }

  @Override
  public synchronized void onProductConnect(int id) {
    generation++;
    connected = true;
  }

  @Override
  public synchronized void onProductChanged(int id) {
    generation++;
  }

  @Override
  public synchronized void onProductDisconnect(int id) {
    connected = false;
    generation++;
  }

  @Override
  public void onDatabaseDownloadProgress(long current, long total) {}

  @Override
  public void onRemoteServerCompatibleError(IDJIError error) {
    status = "SDK incompatibility · " + error.errorCode();
  }

  @Override
  public void onRemoteServerStateUpdated(ServerState state) {}
}
