package in.sankalp.prelims;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public final class ScanPhoto extends ContentProvider {
    public static final Uri PHOTO=Uri.parse("content://in.sankalp.prelims.photo/capture.jpg");
    public static File file(Context c){return new File(c.getCacheDir(),"capture.jpg");}
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return PHOTO.equals(uri)?"image/jpeg":null;}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        if(!PHOTO.equals(uri))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri,String[] cols,String where,String[] args,String order){
        if(!PHOTO.equals(uri))return null;
        if(cols==null)cols=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor c=new MatrixCursor(cols);
        MatrixCursor.RowBuilder row=c.newRow();
        for(String key:cols){
            if(OpenableColumns.DISPLAY_NAME.equals(key))row.add("capture.jpg");
            else if(OpenableColumns.SIZE.equals(key))row.add(file(getContext()).length());
            else row.add(null);
        }
        return c;
    }
    @Override public int delete(Uri u,String w,String[] args){return 0;}
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String w,String[] args){return 0;}
}
