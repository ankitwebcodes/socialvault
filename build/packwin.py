import os,shutil,subprocess
B=os.path.expanduser('~/sv/build');os.chdir(B)
shutil.rmtree('win',ignore_errors=True);subprocess.check_call(['unzip','-q','win.zip','-d','win'])
os.rename('win/electron.exe','win/SocialVault.exe')
os.remove('win/resources/default_app.asar')
shutil.copytree(os.path.expanduser('~/sv/app'),'win/resources/app')
# LICENSE kept; drop the default version file noise is fine
if os.path.exists('sv-win.zip'): os.remove('sv-win.zip')
# zip with top folder SocialVault/
root='SocialVault-Windows'
if os.path.exists(root): shutil.rmtree(root)
os.rename('win',root)
subprocess.check_call(f'zip -qry sv-win.zip "{root}"',shell=True)
os.rename(root,'win')
print('win',os.path.getsize('sv-win.zip'),os.path.exists('win/SocialVault.exe'))
