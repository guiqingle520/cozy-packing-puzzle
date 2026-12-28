package com.cozypack.game;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "CozyBackup")
public class CozyBackupPlugin extends Plugin {
    private static final int MAX_BACKUP_BYTES = 1024 * 1024;
    private static final int READ_BUFFER_SIZE = 8192;
    private static final String DEFAULT_FILE_NAME = "cozy-pack-backup.json";
    private static final String SHARE_DIR_NAME = "backups";
    private static final String JSON_MIME_TYPE = "application/json";
    private static final String SIZE_LIMIT_ERROR =
        "文件体积超出备份上限（最大 1 MB），请确认选择了正确的备份文件。";

    @Override
    protected Bundle saveInstanceState() {
        // 避免将最多 1 MB 的备份 JSON 写入 Activity Bundle，防止 TransactionTooLargeException。
        return null;
    }

    @PluginMethod
    public void exportBackup(PluginCall call) {
        String content = call.getString("content");
        if (content == null || content.isEmpty()) {
            resolveError(call, "备份内容为空，无法导出。");
            return;
        }
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BACKUP_BYTES) {
            resolveError(call, "备份文件超出上限（最大 1 MB），无法导出。");
            return;
        }

        String fileName = sanitizeFileName(call.getString("fileName", DEFAULT_FILE_NAME));
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(JSON_MIME_TYPE);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);

        try {
            startActivityForResult(call, intent, "handleExportResult");
        } catch (ActivityNotFoundException ignored) {
            // 部分精简 ROM 未内置 DocumentsUI，回退到应用缓存目录 + FileProvider 系统分享。
            shareBackupFallback(call, fileName, bytes);
        }
    }

    @ActivityCallback
    protected void handleExportResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        Intent data = result.getData();
        Uri uri = data != null ? data.getData() : null;
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            resolveStatus(call, "cancelled");
            return;
        }

        String content = call.getString("content");
        if (content == null || content.isEmpty()) {
            resolveError(call, "备份内容已失效，请重新点击备份。");
            return;
        }

        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        try (OutputStream stream = openTruncatedOutputStream(uri)) {
            if (stream == null) {
                throw new IOException("OutputStream unavailable");
            }
            stream.write(bytes);
            stream.flush();
            resolveStatus(call, "exported");
        } catch (IOException | SecurityException ignored) {
            resolveError(call, "写入备份文件失败，请确认目标位置可写。");
        }
    }

    @ActivityCallback
    protected void handleShareResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        // Android 分享面板在成功发送后通常仍返回 RESULT_CANCELED，统一回传 shared。
        resolveStatus(call, "shared");
    }

    @PluginMethod
    public void pickBackup(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // 放宽为 */*，避免部分系统文件选择器将聊天软件保存的 .json 置灰不可选。
        intent.setType("*/*");

        try {
            startActivityForResult(call, intent, "handlePickResult");
        } catch (ActivityNotFoundException ignored) {
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            fallback.setType("*/*");
            try {
                startActivityForResult(call, fallback, "handlePickResult");
            } catch (ActivityNotFoundException error) {
                resolveError(call, "当前设备未找到可用的文件选择器。");
            }
        }
    }

    @ActivityCallback
    protected void handlePickResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        Intent data = result.getData();
        Uri uri = data != null ? data.getData() : null;
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            resolveStatus(call, "cancelled");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        String fileName = "";
        Long reportedSize = null;
        try (Cursor cursor = resolver.query(
            uri,
            new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE },
            null,
            null,
            null
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (nameIndex >= 0 && !cursor.isNull(nameIndex)) {
                    fileName = cursor.getString(nameIndex);
                }
                int sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                    reportedSize = cursor.getLong(sizeIndex);
                }
            }
        } catch (RuntimeException ignored) {
            // 部分文档提供方不完整实现元数据列，继续走流式体积限制读取。
        }

        if (reportedSize != null && reportedSize > MAX_BACKUP_BYTES) {
            resolveError(call, SIZE_LIMIT_ERROR);
            return;
        }

        try (InputStream stream = resolver.openInputStream(uri)) {
            if (stream == null) {
                throw new IOException("InputStream unavailable");
            }
            byte[] contentBytes = readBytesWithinLimit(stream, MAX_BACKUP_BYTES);
            if (contentBytes == null) {
                resolveError(call, SIZE_LIMIT_ERROR);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("status", "picked");
            ret.put("fileName", fileName);
            ret.put("content", new String(contentBytes, StandardCharsets.UTF_8));
            call.resolve(ret);
        } catch (IOException | SecurityException ignored) {
            resolveError(call, "读取所选备份文件失败，请重试。");
        }
    }

    private OutputStream openTruncatedOutputStream(Uri uri) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        try {
            return resolver.openOutputStream(uri, "wt");
        } catch (IllegalArgumentException | UnsupportedOperationException ignored) {
            return resolver.openOutputStream(uri);
        }
    }

    private byte[] readBytesWithinLimit(InputStream stream, int maxBytes) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[READ_BUFFER_SIZE];
        int total = 0;
        int read;
        while ((read = stream.read(chunk)) != -1) {
            total += read;
            if (total > maxBytes) {
                return null;
            }
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    private void shareBackupFallback(PluginCall call, String fileName, byte[] bytes) {
        try {
            File backupDir = new File(getContext().getCacheDir(), SHARE_DIR_NAME);
            if (!backupDir.exists() && !backupDir.mkdirs()) {
                throw new IOException("Cannot create backup cache directory");
            }
            cleanupOldBackups(backupDir);
            File targetFile = new File(backupDir, fileName);
            try (FileOutputStream stream = new FileOutputStream(targetFile)) {
                stream.write(bytes);
                stream.flush();
            }

            Uri shareUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                targetFile
            );
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(JSON_MIME_TYPE);
            sendIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, fileName);
            sendIntent.setClipData(ClipData.newRawUri(fileName, shareUri));
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, "备份拾光收纳箱收藏");
            startActivityForResult(call, chooser, "handleShareResult");
        } catch (ActivityNotFoundException | IOException | IllegalArgumentException | SecurityException ignored) {
            resolveError(call, "无法打开系统文件保存或分享面板。");
        }
    }

    private void cleanupOldBackups(File backupDir) {
        File[] existing = backupDir.listFiles();
        if (existing == null) {
            return;
        }
        for (File file : existing) {
            if (file.isFile()) {
                file.delete();
            }
        }
    }

    private String sanitizeFileName(String rawFileName) {
        String candidate = rawFileName == null ? "" : rawFileName.trim();
        candidate = candidate.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", "_");
        while (candidate.startsWith(".")) {
            candidate = candidate.substring(1);
        }
        if (candidate.isEmpty()) {
            return DEFAULT_FILE_NAME;
        }
        if (!candidate.toLowerCase(java.util.Locale.ROOT).endsWith(".json")) {
            candidate = candidate + ".json";
        }
        return candidate;
    }

    private void resolveStatus(PluginCall call, String status) {
        JSObject ret = new JSObject();
        ret.put("status", status);
        call.resolve(ret);
    }

    private void resolveError(PluginCall call, String message) {
        JSObject ret = new JSObject();
        ret.put("status", "error");
        ret.put("error", message);
        call.resolve(ret);
    }
}
