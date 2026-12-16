// Run from the project root with Node 18+, JDK 17+ and Android SDK 35.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, homedir } from 'node:os';

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if (!sdk || !process.env.JAVA_HOME) throw Error('Set ANDROID_HOME and JAVA_HOME');
const tools = join(sdk,'build-tools','35.0.0');
const platform = join(sdk,'platforms','android-35','android.jar');
const temp = mkdtempSync(join(tmpdir(),'exam-apk-'));
const assets = join(temp,'assets');
const classes = join(temp,'classes');
mkdirSync(assets); mkdirSync(classes);
const output = resolve(process.argv[2] || 'ExamReviewer.apk');
const run = (bin,...args) => execFileSync(bin,args,{cwd:temp,stdio:'inherit'});
const jdk = (name,...args) => run(join(process.env.JAVA_HOME,'bin',name),...args);
const tool = (name,...args) => run(join(tools,name),...args);
const jar = (name,...args) => jdk('java','-jar',join(tools,'lib',name+'.jar'),...args);
for(const file of readdirSync('.').filter(f=>f.endsWith('.js')||f==='index.html')) copyFileSync(file,join(assets,file));
jdk('javac','-encoding','UTF-8','-source','8','-target','8','-bootclasspath',platform,'-d',classes,resolve('android/MainActivity.java'));
jdk('jar','cf','app.jar','-C',classes,'.');
jdk('java','-cp',join(tools,'lib','d8.jar'),'com.android.tools.r8.D8','--lib',platform,'--min-api','26','app.jar');
tool('aapt','package','-f','-M',resolve('android/AndroidManifest.xml'),'-I',platform,'-A',assets,'-F','base.apk');
tool('aapt','add','base.apk','classes.dex');
tool('zipalign','-f','4','base.apk','aligned.apk');
const key = process.env.EDR_DEBUG_KEY || join(homedir(),'.android','debug.keystore');
if (!existsSync(key)) {
  mkdirSync(resolve(key,'..'),{recursive:true});
  jdk('keytool','-genkeypair','-keystore',key,'-alias','androiddebugkey','-keyalg','RSA','-validity','10000','-storepass','android','-keypass','android','-dname','CN=Android Debug,O=Android,C=US');
}
jar('apksigner','sign','--ks',key,'--ks-pass','pass:android','--key-pass','pass:android','--ks-key-alias','androiddebugkey','--out','signed.apk','aligned.apk');
jar('apksigner','verify','--verbose','signed.apk');
copyFileSync(join(temp,'signed.apk'),output);
console.log(output);

