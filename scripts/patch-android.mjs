// npx cap add android 다음에 실행: 광고 앱 ID, 광고 ID 권한, 세로 화면, 버전, 서명, 한국어 앱 이름을 넣습니다.
// 환경 변수: ADMOB_APP_ID, VERSION_CODE, VERSION_NAME, KEYSTORE_FILE, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD
import fs from 'node:fs';
import path from 'node:path';

const TEST_ADMOB_APP_ID = 'ca-app-pub-3940256099942544~3347511713'; // 구글 공식 테스트 앱 ID
const env = process.env;
const admobAppId = (env.ADMOB_APP_ID || '').trim() || TEST_ADMOB_APP_ID;
const versionCode = parseInt(env.VERSION_CODE || '1', 10);
const versionName = (env.VERSION_NAME || '1.0.0').trim();
if (!/^ca-app-pub-\d+~\d+$/.test(admobAppId)) throw new Error('ADMOB_APP_ID 형식이 틀렸어요 (ca-app-pub-숫자~숫자): ' + admobAppId);
if (!(versionCode >= 1)) throw new Error('VERSION_CODE가 숫자가 아니에요');

const root = path.resolve('android');
const manifestPath = path.join(root, 'app/src/main/AndroidManifest.xml');
const gradlePath = path.join(root, 'app/build.gradle');
const must = (cond, msg) => { if (!cond) throw new Error('패치 실패: ' + msg); };

// 1) AndroidManifest
let m = fs.readFileSync(manifestPath, 'utf8');
if (!m.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  must(m.includes('</application>'), '</application> 없음');
  m = m.replace('</application>', `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${admobAppId}" />\n    </application>`);
}
if (!m.includes('com.google.android.gms.permission.AD_ID')) {
  m = m.replace('<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />');
  must(m.includes('permission.AD_ID'), 'AD_ID 권한 추가 실패');
}
if (!m.includes('android:screenOrientation')) {
  m = m.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="portrait"');
  must(m.includes('screenOrientation'), '세로 화면 설정 실패');
}
fs.writeFileSync(manifestPath, m);

// 2) app/build.gradle: 버전 + 서명
let g = fs.readFileSync(gradlePath, 'utf8');
g = g.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`).replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
must(g.includes(`versionCode ${versionCode}`), 'versionCode 변경 실패');
if (env.KEYSTORE_FILE) {
  must(fs.existsSync(env.KEYSTORE_FILE), '키 파일 없음: ' + env.KEYSTORE_FILE);
  if (!g.includes('signingConfigs')) {
    g = g.replace('    buildTypes {', `    signingConfigs {
        release {
            storeFile file(System.getenv("KEYSTORE_FILE"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias System.getenv("KEY_ALIAS") ?: "upload"
            keyPassword System.getenv("KEY_PASSWORD") ?: System.getenv("KEYSTORE_PASSWORD")
        }
    }
    buildTypes {`);
    g = g.replace(/release \{\n(\s+)minifyEnabled false/, 'release {\n$1signingConfig signingConfigs.release\n$1minifyEnabled false');
    must(g.includes('signingConfig signingConfigs.release'), '서명 설정 실패');
  }
} else {
  console.warn('[주의] KEYSTORE_FILE 없음 → 서명하지 않은 빌드가 됩니다(구글 플레이 업로드 불가)');
}
fs.writeFileSync(gradlePath, g);

// 3) 한국어 기기에서는 앱 이름을 '반딧불 길잡이'로
const ko = path.join(root, 'app/src/main/res/values-ko');
fs.mkdirSync(ko, { recursive: true });
fs.writeFileSync(path.join(ko, 'strings.xml'), `<?xml version='1.0' encoding='utf-8'?>\n<resources>\n    <string name="app_name">반딧불 길잡이</string>\n    <string name="title_activity_main">반딧불 길잡이</string>\n</resources>\n`);


// 4) 상단 상태바·하단 내비게이션 바 뒤를 게임 배경색(남색)으로: 흰 띠 제거, 아이콘은 밝게
const resDir = path.join(root, 'app/src/main/res');
fs.writeFileSync(path.join(resDir, 'values/fp_colors.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="fp_window_bg">#0A1830</color>\n</resources>\n`);
const stylesPath = path.join(resDir, 'values/styles.xml');
let st = fs.readFileSync(stylesPath, 'utf8');
if (!st.includes('fp_window_bg')) {
  const items = `        <item name="android:windowBackground">@color/fp_window_bg</item>
        <item name="android:statusBarColor">@color/fp_window_bg</item>
        <item name="android:navigationBarColor">@color/fp_window_bg</item>
        <item name="android:windowLightStatusBar">false</item>
`;
  st = st.replace(/(<style name="AppTheme\.NoActionBar"[^>]*>\n)/, `$1${items}`);
  must(st.includes('fp_window_bg'), '테마 배경색 설정 실패');
  fs.writeFileSync(stylesPath, st);
}

// Firebase 분석: 설정 파일을 넣으면 Capacitor 템플릿이 google-services 플러그인을 자동 적용
const gsSrc = path.resolve('android-config/google-services.json');
if (fs.existsSync(gsSrc)) { fs.copyFileSync(gsSrc, path.join(root, 'app/google-services.json')); console.log('[patch-android] google-services.json 넣음 (Firebase 분석)'); }
console.log(`[patch-android] AdMob 앱 ID: ${admobAppId}${admobAppId === TEST_ADMOB_APP_ID ? ' (테스트용)' : ''}`);
console.log(`[patch-android] versionCode ${versionCode}, versionName ${versionName}, 서명 ${env.KEYSTORE_FILE ? '있음' : '없음'}`);

// v178: 알림 아이콘(흰색 실루엣) — @capacitor/local-notifications smallIcon
{
  const dir = path.join(root, 'app/src/main/res/drawable'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ic_stat_firefly.xml'), `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#FFFFFFFF" android:pathData="M12,9.5a4,4 0,1 1,0 8a4,4 0,1 1,0 -8z"/>
  <path android:fillColor="#FFFFFFFF" android:pathData="M7.5,4.5c2.2,0 3.8,1.7 4,4c-2.3,0.4 -4.6,-0.5 -5.5,-2.2c-0.3,-0.9 0.4,-1.8 1.5,-1.8z"/>
  <path android:fillColor="#FFFFFFFF" android:pathData="M16.5,4.5c-2.2,0 -3.8,1.7 -4,4c2.3,0.4 4.6,-0.5 5.5,-2.2c0.3,-0.9 -0.4,-1.8 -1.5,-1.8z"/>
  <path android:fillColor="#FFFFFFFF" android:pathData="M12,19.3a1.5,1.5 0,1 1,0 3a1.5,1.5 0,1 1,0 -3z"/>
</vector>`);
  console.log('알림 아이콘 추가: ic_stat_firefly');
}

// v178: 알림은 정확한 시각이 필요 없음 → 플러그인의 SCHEDULE_EXACT_ALARM 권한 제거 (Play 정확한 알람 정책 신고 불필요)
{
  let mm = fs.readFileSync(manifestPath, 'utf8');
  if (!mm.includes('xmlns:tools=')) mm = mm.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  if (!mm.includes('SCHEDULE_EXACT_ALARM')) mm = mm.replace('<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" tools:node="remove" />');
  must(mm.includes('SCHEDULE_EXACT_ALARM'), 'SCHEDULE_EXACT_ALARM 제거 설정 실패');
  fs.writeFileSync(manifestPath, mm); console.log('SCHEDULE_EXACT_ALARM 제거');
}
