import os,shutil,subprocess,plistlib
from PIL import Image
B=os.path.expanduser('~/sv/build');os.chdir(B)
shutil.rmtree('mac',ignore_errors=True);subprocess.check_call(['unzip','-q','e.zip','-d','mac'])
os.rename('mac/Electron.app','mac/SocialVault.app');A='mac/SocialVault.app/Contents'
os.rename(A+'/MacOS/Electron',A+'/MacOS/SocialVault')
os.remove(A+'/Resources/default_app.asar')
shutil.copytree(os.path.expanduser('~/sv/app'),A+'/Resources/app')
Image.open('1024.png').save(A+'/Resources/electron.icns')
f=A+'/Info.plist';p=plistlib.load(open(f,'rb'))
p.update(CFBundleName='SocialVault',CFBundleDisplayName='SocialVault',CFBundleExecutable='SocialVault',CFBundleIdentifier='local.socialvault.app',CFBundleShortVersionString='1.0.0',CFBundleVersion='1',LSApplicationCategoryType='public.app-category.utilities')
p.pop('ElectronAsarIntegrity',None)
for k in [k for k in p if k.endswith('UsageDescription')]: p.pop(k)
plistlib.dump(p,open(f,'wb'))
r=subprocess.run([os.path.expanduser('~/sv/rc/bin/rcodesign'),'sign','mac/SocialVault.app'],capture_output=True,text=True);print(r.returncode,(r.stderr+r.stdout)[-300:])
for x in ['MacOS/SocialVault','Frameworks/Electron Framework.framework/Versions/A/Electron Framework']:
    r=subprocess.run([os.path.expanduser('~/sv/rc/bin/rcodesign'),'verify',A+'/'+x],capture_output=True,text=True);print((r.stderr+r.stdout)[-300:])
if os.path.exists('sv.zip'): os.remove('sv.zip')
subprocess.check_call('cd mac && zip -qry ../sv.zip SocialVault.app',shell=True);print(os.path.getsize('sv.zip'))
