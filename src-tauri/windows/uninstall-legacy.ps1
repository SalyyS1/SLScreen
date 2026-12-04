$ErrorActionPreference='SilentlyContinue'
try{
$n=@('Openscreen','OpenScreen','SLScreen','slscreen','wgc-capture','cursor-sampler','whisper-stt-server')
Get-Process|?{$_.Id -ne $PID -and $n -contains $_.ProcessName}|%{Stop-Process -Id $_.Id -Force}
Start-Sleep -Milliseconds 600
Get-AppxPackage -Name '*OpenScreen*'|Remove-AppxPackage
$k='Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
foreach($r in @("HKCU:\$k","HKLM:\$k","HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*")){
Get-ItemProperty $r|%{$dn=[string]$_.DisplayName;$kn=[string]$_.PSChildName
$hit=($dn -match '^(OpenScreen|Openscreen|SLScreen)\b') -or ($kn -in @('5b412b41-8d8b-5faf-b557-de4fe681e5fc','6f03e36b-f2c5-5203-b257-819ea6e7cc4b','com.etiennelescot.openscreen','vn.salyyy.slscreen','Openscreen','SLScreen'))
if(-not $hit){return}
$c=if($_.QuietUninstallString){[string]$_.QuietUninstallString}else{[string]$_.UninstallString}
if(-not $c){return}
if($c -match '(?i)msiexec'){
$g=if($kn -match '^\{[0-9A-Fa-f-]+\}$'){$kn}elseif($c -match '(\{[0-9A-Fa-f-]+\})'){$Matches[1]}else{$null}
if($g){$p=Start-Process msiexec.exe -ArgumentList "/x $g /qn /norestart" -WindowStyle Hidden -PassThru;if($p){[void]$p.WaitForExit(45000)}}
return}
$e=if($c -match '^\s*"([^"]+\.exe)"'){$Matches[1]}elseif($c -match '^\s*([^\s]+\.exe)'){$Matches[1]}else{$null}
if($e -and (Test-Path -LiteralPath $e)){
$d=[string]$_.InstallLocation;if(-not $d -or -not (Test-Path -LiteralPath $d)){$d=Split-Path -Parent $e};$d=$d.TrimEnd('\')
$cu=if($c -match '(?i)/currentuser'){'/currentuser '}else{''}
$p=Start-Process -FilePath $e -ArgumentList "$cu/S _?=$d" -WindowStyle Hidden -PassThru;if($p){[void]$p.WaitForExit(45000)}
Remove-Item -LiteralPath $e -Force
if($d -and (Test-Path -LiteralPath $d) -and ((Get-ChildItem -LiteralPath $d -Force|Measure-Object).Count -eq 0)){Remove-Item -LiteralPath $d -Force}
}}}
foreach($l in @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'OpenScreen.lnk'),(Join-Path ([Environment]::GetFolderPath('Desktop')) 'Openscreen.lnk'),(Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\OpenScreen.lnk'),(Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Openscreen.lnk'))){if(Test-Path -LiteralPath $l){Remove-Item -LiteralPath $l -Force}}
}catch{}
exit 0
