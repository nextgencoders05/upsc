package in.sankalp.prelims;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    private static final String HOME="https://"+HOST+"/index.html?mobile=1";
    private static final int CAMERA=20,IMAGE=21,SAVE=22;
    private static final int GRANTS=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private ValueCallback<Uri[]> chooser;
    private WebView web;
    private byte[] notes;

    private void say(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        ScanPhoto.file(this).delete();
        getWindow().setStatusBarColor(0xffe4edff);
        getWindow().setNavigationBarColor(0xffe4edff);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        FrameLayout frame=new FrameLayout(this);
        frame.setBackgroundColor(0xffe4edff);
        if(Build.VERSION.SDK_INT>=35){
            frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener(){
                public WindowInsets onApplyWindowInsets(View v, WindowInsets wi){
                    android.graphics.Insets i=wi.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                    v.setPadding(i.left,i.top,i.right,i.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        web=new WebView(this);
        frame.addView(web,new FrameLayout.LayoutParams(-1,-1));
        setContentView(frame);
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSaveFormData(false);
        web.addJavascriptInterface(new Notes(),"SankalpFiles");
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();
                if(!HOST.equals(u.getHost()))return null;
                String path=u.getPath();
                if(path==null || !path.matches("/[a-zA-Z0-9_./-]+") || path.contains(".."))return missing();
                String mime="application/octet-stream";
                if(path.endsWith(".html"))mime="text/html";
                else if(path.endsWith(".css"))mime="text/css";
                else if(path.endsWith(".js")||path.endsWith(".mjs"))mime="application/javascript";
                else if(path.endsWith(".webmanifest"))mime="application/manifest+json";
                else if(path.endsWith(".png"))mime="image/png";
                else if(path.endsWith(".gz"))mime="application/gzip";
                try{
                    return new WebResourceResponse(mime,mime.startsWith("text/")||path.endsWith(".js")?"UTF-8":null,getAssets().open(path.substring(1)));
                }catch(IOException ex){return missing();}
            }
            private WebResourceResponse missing(){
                return new WebResourceResponse("text/plain","UTF-8",404,"Missing",Collections.<String,String>emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();
                if(HOME.equals(u.toString()))return false;
                if(request.isForMainFrame() && "https".equals(u.getScheme()) && !HOST.equals(u.getHost())){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE));}
                    catch(ActivityNotFoundException ex){say("No browser available.");}
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> result,FileChooserParams params){
                finishChoice(null);
                chooser=result;
                if(params.isCaptureEnabled()){
                    ScanPhoto.file(MainActivity.this).delete();
                    Intent camera=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    camera.putExtra(MediaStore.EXTRA_OUTPUT,ScanPhoto.PHOTO);
                    camera.setClipData(ClipData.newRawUri("Question paper",ScanPhoto.PHOTO));
                    camera.addFlags(GRANTS);
                    try{startActivityForResult(camera,CAMERA);return true;}
                    catch(RuntimeException ex){say("Camera unavailable. Choose an image instead.");}
                }
                try{
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),IMAGE);
                }catch(RuntimeException ex){finishChoice(null);say("Cannot open image picker.");}
                return true;
            }
        });
        web.loadUrl(HOME);
    }
    final class Notes {
        @JavascriptInterface public void writeFile(final String name,final String text,final String mime){
            if(text==null||text.length()>32000000||name==null||mime==null)return;
            runOnUiThread(new Runnable(){
                public void run(){
                    if(notes!=null||web==null||!HOME.equals(web.getUrl()))return;
                    try{notes=android.util.Base64.decode(text,android.util.Base64.DEFAULT);}catch(IllegalArgumentException e){say("Cannot decode file.");return;}
                    Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime);
                    save.putExtra(Intent.EXTRA_TITLE,name.replaceAll("[^A-Za-z0-9_. -]","_"));
                    try{startActivityForResult(save,SAVE);}
                    catch(RuntimeException ex){notes=null;say("Cannot open document picker.");}
                }
            });
        }
    }
    private void finishChoice(Uri uri){
        if(chooser!=null)chooser.onReceiveValue(uri==null?null:new Uri[]{uri});
        chooser=null;
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        boolean ok=result==RESULT_OK;
        Uri u=ok && data!=null?data.getData():null;
        if(request==CAMERA){
            revokeUriPermission(ScanPhoto.PHOTO,GRANTS);
            finishChoice(ok && ScanPhoto.file(this).length()>0?ScanPhoto.PHOTO:null);
        }else if(request==IMAGE){
            finishChoice(u!=null && "content".equals(u.getScheme())?u:null);
        }else if(request==SAVE){
            if(u!=null && notes!=null && "content".equals(u.getScheme())){
                try(OutputStream stream=getContentResolver().openOutputStream(u)){
                    stream.write(notes);
                    say("File saved.");
                }catch(Exception ex){say("Could not save file.");}
            }
            notes=null;
        }
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(function(){const exit=document.querySelector('.mock .bar button');if(exit){exit.click();return true;}if(document.querySelector('.mock'))return false;const b=document.querySelector('.dock button');if(b&&!b.hasAttribute('aria-current')){b.click();return true;}return false;})()",new ValueCallback<String>(){
            public void onReceiveValue(String handled){if(!"true".equals(handled))moveTaskToBack(true);}
        });
    }
    @Override protected void onDestroy(){
        finishChoice(null);
        if(web!=null){web.destroy();web=null;}
        ScanPhoto.file(this).delete();
        super.onDestroy();
    }
}
