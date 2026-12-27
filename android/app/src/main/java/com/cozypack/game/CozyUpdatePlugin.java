package com.cozypack.game;

import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.MessageDigest;

@CapacitorPlugin(name = "CozyUpdate")
public class CozyUpdatePlugin extends Plugin {
    // GitHub Releases 正式 APK 的签名证书指纹，用于判断能否覆盖安装。
    private static final String RELEASE_CERTIFICATE_SHA256 =
        "b2c83b02b6c2ef74e76e2179f4bc3b49df57912165ff8a8cb8d53f114cf4adb0";

    @PluginMethod
    public void isOfficialRelease(PluginCall call) {
        boolean eligible = false;
        try {
            if ((getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
                PackageManager manager = getContext().getPackageManager();
                String packageName = getContext().getPackageName();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    byte[] expected = new byte[32];
                    for (int i = 0; i < expected.length; i++) {
                        expected[i] = (byte) Integer.parseInt(RELEASE_CERTIFICATE_SHA256.substring(i * 2, i * 2 + 2), 16);
                    }
                    eligible = manager.hasSigningCertificate(packageName, expected, PackageManager.CERT_INPUT_SHA256);
                } else {
                    Signature[] signatures = manager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures;
                    if (signatures != null && signatures.length == 1) {
                        byte[] digest = MessageDigest.getInstance("SHA-256").digest(signatures[0].toByteArray());
                        StringBuilder fingerprint = new StringBuilder();
                        for (byte value : digest) {
                            fingerprint.append(String.format(java.util.Locale.ROOT, "%02x", value & 0xff));
                        }
                        eligible = RELEASE_CERTIFICATE_SHA256.equals(fingerprint.toString());
                    }
                }
            }
        } catch (Exception ignored) {
            // 无法确认签名时不显示更新提示。
        }
        JSObject result = new JSObject();
        result.put("eligible", eligible);
        call.resolve(result);
    }
}
