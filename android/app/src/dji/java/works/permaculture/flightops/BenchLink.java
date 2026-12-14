package works.permaculture.flightops;

final class BenchLink {
  static boolean available() {
    return true;
  }

  static void open(android.app.Activity activity, String surveyId) {
    activity.startActivity(
        new android.content.Intent(activity, BenchActivity.class).putExtra("surveyId", surveyId));
  }
}
