set -eu
mkdir -p classes dex
SDK=android-35/android.jar
BT=android-15
java -jar ecj.jar -1.8 -proc:none -nowarn -bootclasspath "$SDK" -d classes MainActivity.java ScanPhoto.java
"$BT"/d8 --min-api 26 --lib "$SDK" --output dex classes/in/sankalp/prelims/*.class
"$BT"/aapt2 compile --dir res -o res.zip
"$BT"/aapt2 link -o base.apk -I "$SDK" -A assets --manifest AndroidManifest.xml res.zip
python - <<'PY'
import zipfile
with zipfile.ZipFile('base.apk','a') as z:z.write('dex/classes.dex','classes.dex',zipfile.ZIP_DEFLATED)
PY
"$BT"/zipalign -f -p 4 base.apk aligned.apk
umask 077
test -f signing.p12 && test -f signpass || { echo "Existing signing certificate required"; exit 1; }
"$BT"/apksigner sign --ks signing.p12 --ks-pass file:signpass --out ../Sankalp-UPSC-1.0.2.apk aligned.apk
"$BT"/apksigner verify --verbose ../Sankalp-UPSC-1.0.2.apk
"$BT"/zipalign -c 4 ../Sankalp-UPSC-1.0.2.apk
"$BT"/aapt dump badging ../Sankalp-UPSC-1.0.2.apk |head -14
