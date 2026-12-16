package com.yedraken.examreviewer;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import java.io.*;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private ValueCallback<Uri[]> callback;
    private String exportText;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
              @Override public WindowInsets onApplyWindowInsets(View v,WindowInsets insets) {
                android.graphics.Insets pad = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(pad.left, pad.top, pad.right, pad.bottom);
                return insets;
              }
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri url = req.getUrl();
                if (!HOST.equals(url.getHost())) return null;
                String path = url.getLastPathSegment();
                if (path != null && path.matches("[a-zA-Z0-9_-]+\\.(html|js)")) {
                    try {
                        return new WebResourceResponse(path.endsWith(".js") ? "text/javascript" : "text/html",
                            "UTF-8", getAssets().open(path));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri url = req.getUrl();
                if (HOST.equals(url.getHost()) && "https".equals(url.getScheme())) return false;
                if (req.isForMainFrame() && ("https".equals(url.getScheme()) || "http".equals(url.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,url)); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsPrompt(WebView view,String url,String message,String value,JsPromptResult result) {
                if (!HOST.equals(Uri.parse(url).getHost()) || !message.startsWith("export:")) return false;
                if (exportText!=null) { result.cancel(); return true; }
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(message.endsWith(".json") ? "application/json" : "text/plain")
                    .putExtra(Intent.EXTRA_TITLE,message.substring(7));
                exportText=value;
                try { startActivityForResult(save,11); result.confirm("ok"); }
                catch (android.content.ActivityNotFoundException e) { exportText=null; result.cancel(); }
                return true;
            }
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> result,FileChooserParams params) {
                if (callback != null) callback.onReceiveValue(null);
                callback = result;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(pick,10); }
                catch (android.content.ActivityNotFoundException e) { callback.onReceiveValue(null); callback=null; }
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override protected void onActivityResult(int req,int code,Intent data) {
        super.onActivityResult(req,code,data);
        if (req==11 && exportText!=null) {
            String text=exportText;
            exportText=null;
            if (code==RESULT_OK && data!=null && data.getData()!=null) {
                String message="Saved";
                try (OutputStream stream=getContentResolver().openOutputStream(data.getData(),"wt")) {
                    stream.write(text.getBytes("UTF-8"));
                } catch (Exception e) { message="Could not save file"; }
                android.widget.Toast.makeText(this,message,android.widget.Toast.LENGTH_SHORT).show();
            }
        }
        if (req==10 && callback!=null) {
            callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(code,data));
            callback=null;
        }
    }

    @Override public void onBackPressed() {
        if(web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
