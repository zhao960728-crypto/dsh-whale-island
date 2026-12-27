[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$NodeExe,
    [Parameter(Mandatory)][string]$NodeLicense,
    [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$target=[IO.Path]::GetFullPath($Destination)
if(Test-Path -LiteralPath $target){throw '请选择一个新目录，避免覆盖已有版本。'}
$node=(Get-Item -LiteralPath $NodeExe).FullName
$license=(Get-Item -LiteralPath $NodeLicense).FullName
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if(!(Test-Path -LiteralPath $compiler -PathType Leaf)){throw '需要 Windows 的 .NET Framework C# 编译器。'}
& $node -e "if(process.platform!=='win32'||process.arch!=='x64')process.exit(1);require('node:sqlite')"
if($LASTEXITCODE){throw '请使用包含 node:sqlite 的 64 位 Windows Node.js。'}
$files=@('鲸屿-江南水院-3D.html','lib/standalone.js','lib/archive.js','lib/bridge.js','lib/memory.js','lib/sync.js','lib/http.js','lib/room/life.js','lib/room/rhythm.js','lib/room/character.js','lib/room/leisure.js','lib/room/hope.js','lib/room/interests.js','lib/room/notebook.js','NOTICE.md')
$pkg=Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$app=Join-Path $target 'app'
$bin=Join-Path $app 'runtime'
[void][IO.Directory]::CreateDirectory($bin)
foreach($item in $files){
    $path=Join-Path $app $item
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
    Copy-Item -LiteralPath (Join-Path $root $item) -Destination $path
}
$info=@{name='whale-island';version=$pkg.version;type='module';private=$true}
[IO.File]::WriteAllText((Join-Path $app 'package.json'),($info|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
Copy-Item -LiteralPath $node -Destination (Join-Path $bin 'node.exe')
Copy-Item -LiteralPath $license -Destination (Join-Path $bin 'LICENSE')
$help=(Get-Content -LiteralPath (Join-Path $root 'README.md') -Encoding utf8 -Raw) -split '## 开发与打包'
[IO.File]::WriteAllText((Join-Path $app '使用说明.md'),$help[0],[Text.UTF8Encoding]::new($false))
$launcher=Join-Path $target '鲸屿.exe'
$icon=Join-Path $PSScriptRoot 'island.ico'
& $compiler /nologo /codepage:65001 /target:winexe /optimize+ /platform:x64 /reference:System.Windows.Forms.dll "/win32icon:$icon" "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs')
if($LASTEXITCODE -ne 0){throw '启动器生成失败。'}
if(([Diagnostics.FileVersionInfo]::GetVersionInfo($launcher)).FileVersion -ne ($pkg.version+'.0')){throw '请同步更新启动器版本。'}
Write-Output $launcher
