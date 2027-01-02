package app.gradtools;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Saves a backup where the student chooses, with Android's own "save as" screen
 * (no storage permission). The WebView itself drops downloads without an error.
 *
 * Two calls, because Capacitor copies a pending call's options into the
 * activity's saved state, where a large backup would exceed Android's limit:
 * `choose` opens the screen, `write` writes to the place just chosen.
 * `write` succeeds only after the file was read back and matched.
 */
@CapacitorPlugin(name = "BackupFile")
public class BackupFilePlugin extends Plugin {

    private volatile Uri chosen = null;

    @PluginMethod
    public void choose(PluginCall call) {
        chosen = null;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "gradtools-backup.json"));
        try {
            startActivityForResult(call, intent, "onChosen");
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this phone can save files");
        }
    }

    @ActivityCallback
    private void onChosen(PluginCall call, ActivityResult result) {
        if (call == null) return; // Android closed the app meanwhile; nothing was written.
        Intent data = result.getData();
        chosen = result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        JSObject answer = new JSObject();
        answer.put("chosen", chosen != null);
        call.resolve(answer);
    }

    @PluginMethod
    public void write(PluginCall call) {
        Uri target = chosen;
        chosen = null;
        String text = call.getString("data");
        if (target == null || text == null) {
            call.reject("No place was chosen for the file");
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        try {
            try (OutputStream out = resolver.openOutputStream(target, "wt")) {
                if (out == null) throw new IOException("The file could not be opened");
                out.write(bytes);
            }
            try (InputStream in = resolver.openInputStream(target)) {
                if (in == null || !holds(in, bytes)) throw new IOException("The file does not match");
            }
        } catch (Exception e) {
            // Leave no empty or partial file that looks like a backup.
            try {
                DocumentsContract.deleteDocument(resolver, target);
            } catch (Exception ignored) {
                // Some providers cannot delete; restoring refuses a damaged file.
            }
            call.reject("The file was not written");
            return;
        }
        JSObject answer = new JSObject();
        answer.put("name", nameOf(resolver, target));
        call.resolve(answer);
    }

    private static boolean holds(InputStream source, byte[] expected) throws IOException {
        InputStream in = new BufferedInputStream(source);
        for (byte b : expected) if (in.read() != (b & 0xff)) return false;
        return in.read() == -1;
    }

    /** The name Android gave the file, which differs when one already existed. */
    private static String nameOf(ContentResolver resolver, Uri file) {
        String[] column = { OpenableColumns.DISPLAY_NAME };
        try (Cursor cursor = resolver.query(file, column, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getString(0);
        } catch (Exception e) {
            // The file is saved; only its name is unknown.
        }
        return "";
    }
}
