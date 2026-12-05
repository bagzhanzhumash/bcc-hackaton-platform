# Скриншоты упрощённого экрана для презентации: 5 слайдов 1600x900 из http://127.0.0.1:8800/pitch.html
# Запуск: powershell -File presentation\shoot.ps1 [-Scan S-...]  (платформа должна быть запущена: npm start в scanner)
param([string]$Scan = '')
$out = Join-Path $PSScriptRoot 'screens'
New-Item -ItemType Directory -Force $out | Out-Null
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
# отдельный профиль: обычный Edge пользователя не трогаем
$prof = Join-Path $env:TEMP 'secgate-shoot-profile'
$names = @('1-how-it-works', '2-check-result', '3-proof', '4-emulator', '5-fixed-rechecked')
for ($i = 1; $i -le 5; $i++) {
  $url = "http://127.0.0.1:8800/pitch.html?s=$i" + $(if ($Scan) { "&scan=$Scan" } else { '' })
  $file = Join-Path $out ($names[$i - 1] + '.png')
  # ждём только сам процесс: -Wait ждал бы и фоновые процессы Edge, которые не завершаются
  $p = Start-Process -FilePath $edge -PassThru -ArgumentList '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', "--user-data-dir=$prof", '--window-size=1600,900', '--force-device-scale-factor=2', '--virtual-time-budget=8000', "--screenshot=$file", $url
  if (-not $p.WaitForExit(60000)) { Stop-Process -Id $p.Id -Force }
  Write-Output "$file"
}
# прибираем фоновые процессы headless-Edge этого профиля
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*secgate-shoot-profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
