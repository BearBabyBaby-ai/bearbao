package io.github.bearbabybaby_ai.bearbao;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;

/** 手機也裝了熊寶WebOS時：桌面小工具、鎖屏、跳通知都交給 WebOS，這邊的關掉；移除 WebOS 後恢復 */
final class OsMain {
    static final String WEBOS = "com.bearbaby.webos";
    static final String KEY = "xb.osMain";

    private OsMain() {}

    static boolean webosInstalled(Context c) {
        try { c.getPackageManager().getPackageInfo(WEBOS, 0); return true; } catch (Exception e) { return false; }
    }

    static boolean on(Context c) { return "1".equals(WidgetData.prefs(c).getString(KEY, "")); }

    /** 檢查並套用；回傳 true 表示由 WebOS 負責 */
    static boolean check(Context c) {
        boolean has = webosInstalled(c);
        SharedPreferences p = WidgetData.prefs(c);
        boolean was = "1".equals(p.getString(KEY, ""));
        PackageManager pm = c.getPackageManager();
        ComponentName cn = new ComponentName(c, ReminderWidget.class);
        if (has) {
            if (!was) p.edit().putString(KEY, "1").apply();
            try {
                if (pm.getComponentEnabledSetting(cn) != PackageManager.COMPONENT_ENABLED_STATE_DISABLED)
                    pm.setComponentEnabledSetting(cn, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
            } catch (Exception ignored) {}
            try { if (LockCalendar.enabled(c)) LockCalendar.disable(c); } catch (Exception ignored) {}
            if (!was) {
                try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancelAll(); } catch (Exception ignored) {}
            }
        } else if (was) {
            p.edit().remove(KEY).apply();
            try { pm.setComponentEnabledSetting(cn, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, PackageManager.DONT_KILL_APP); } catch (Exception ignored) {}
        }
        return has;
    }
}
