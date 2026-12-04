param(
    [string]$DownloadsDir = "",
    [string]$OptimizacionesDir = "",
    [switch]$Once,
    [switch]$NoPrompt
)

$ErrorActionPreference = "Stop"
$ConfigPath = Join-Path $PSScriptRoot "config_emp.json"

function Get-DefaultDownloads {
    $shell = New-Object -ComObject Shell.Application
    try {
        $dl = $shell.NameSpace("shell:Downloads").Self.Path
        if ($dl -and (Test-Path $dl)) { return $dl }
    } catch {}
    return (Join-Path $env:USERPROFILE "Downloads")
}

function Select-OptimizacionesFolder([string]$InitialPath) {
    Add-Type -AssemblyName System.Windows.Forms
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = "Elegi la carpeta 'optimizaciones' donde se agruparan los pedidos por dia"
    $dlg.ShowNewFolderButton = $true
    if ($InitialPath -and (Test-Path $InitialPath)) {
        $dlg.SelectedPath = $InitialPath
    }
    $res = $dlg.ShowDialog()
    if ($res -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.SelectedPath) {
        return $dlg.SelectedPath
    }
    return ""
}

# Cargar o inicializar configuracion
$config = @{}
if (Test-Path $ConfigPath) {
    try {
        $raw = Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($raw.DownloadsDir) { $config.DownloadsDir = [string]$raw.DownloadsDir }
        if ($raw.OptimizacionesDir) { $config.OptimizacionesDir = [string]$raw.OptimizacionesDir }
    } catch {}
}

if (-not $DownloadsDir) {
    $DownloadsDir = if ($config.DownloadsDir) { $config.DownloadsDir } else { Get-DefaultDownloads }
}

if (-not $OptimizacionesDir) {
    $OptimizacionesDir = $config.OptimizacionesDir
}

if (-not $OptimizacionesDir) {
    $sugerida = Join-Path $env:USERPROFILE "Desktop\optimizaciones"
    if (-not $NoPrompt) {
        $elegida = Select-OptimizacionesFolder $sugerida
        if ($elegida) {
            $OptimizacionesDir = $elegida
        }
    }
    if (-not $OptimizacionesDir) {
        $OptimizacionesDir = $sugerida
    }
}

New-Item -ItemType Directory -Force -Path $DownloadsDir | Out-Null
New-Item -ItemType Directory -Force -Path $OptimizacionesDir | Out-Null

$ProcessedDir = Join-Path $DownloadsDir "_EMP_Procesados"
New-Item -ItemType Directory -Force -Path $ProcessedDir | Out-Null

# Guardar configuracion elegida para futuras ejecuciones
@{
    DownloadsDir = $DownloadsDir
    OptimizacionesDir = $OptimizacionesDir
} | ConvertTo-Json | Set-Content -Path $ConfigPath -Encoding UTF8

function Wait-FileReady([string]$PathFile) {
    for ($i = 0; $i -lt 15; $i++) {
        try {
            $fs = [System.IO.File]::Open($PathFile, 'Open', 'Read', 'None')
            $fs.Close()
            return $true
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }
    return $false
}

function Copy-MergePedido([string]$SourceOrderDir, [string]$TargetDayDir) {
    $orderName = Split-Path $SourceOrderDir -Leaf
    $destOrderDir = Join-Path $TargetDayDir $orderName
    New-Item -ItemType Directory -Force -Path $destOrderDir | Out-Null
    Copy-Item -Path (Join-Path $SourceOrderDir "*") -Destination $destOrderDir -Recurse -Force
    return $destOrderDir
}

function Process-ZipFile([System.IO.FileInfo]$ZipFile) {
    if (-not (Wait-FileReady $ZipFile.FullName)) {
        return 0
    }

    $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("emp_unzip_" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $tempDir | Out-Null
    $agregados = 0

    try {
        Expand-Archive -Path $ZipFile.FullName -DestinationPath $tempDir -Force
        $topDirs = Get-ChildItem -Path $tempDir -Directory

        foreach ($dir in $topDirs) {
            # Caso 1: ZIP por lote -> contiene carpetas por dia DD-MM-YYYY / PED-XXXX_...
            if ($dir.Name -match '^\d{2}-\d{2}-\d{4}$' -or $dir.Name -eq 'SIN_FECHA') {
                $targetDayDir = Join-Path $OptimizacionesDir $dir.Name
                New-Item -ItemType Directory -Force -Path $targetDayDir | Out-Null

                $orderDirs = Get-ChildItem -Path $dir.FullName -Directory
                if ($orderDirs.Count -gt 0) {
                    foreach ($od in $orderDirs) {
                        $dest = Copy-MergePedido $od.FullName $targetDayDir
                        Write-Host ("[{0}] + {1} -> {2}" -f (Get-Date -Format "HH:mm:ss"), $od.Name, $dest) -ForegroundColor Green
                        $agregados++
                    }
                } else {
                    Copy-Item -Path (Join-Path $dir.FullName "*") -Destination $targetDayDir -Recurse -Force
                    $agregados++
                }
            }
            # Caso 2: ZIP individual -> PED-XXXX_CLIENTE (se agrupa en la fecha del ZIP / hoy)
            elseif ($dir.Name -match '^PED-') {
                $dayTag = $ZipFile.LastWriteTime.ToString("dd-MM-yyyy")
                $targetDayDir = Join-Path $OptimizacionesDir $dayTag
                New-Item -ItemType Directory -Force -Path $targetDayDir | Out-Null
                $dest = Copy-MergePedido $dir.FullName $targetDayDir
                Write-Host ("[{0}] + {1} -> {2}" -f (Get-Date -Format "HH:mm:ss"), $dir.Name, $dest) -ForegroundColor Green
                $agregados++
            }
        }

        # Fallback si el ZIP trae archivos sueltos sin subcarpeta PED-
        if ($agregados -eq 0) {
            $dayTag = $ZipFile.LastWriteTime.ToString("dd-MM-yyyy")
            $targetDayDir = Join-Path $OptimizacionesDir $dayTag
            $fallbackSub = Join-Path $targetDayDir ([System.IO.Path]::GetFileNameWithoutExtension($ZipFile.Name))
            New-Item -ItemType Directory -Force -Path $fallbackSub | Out-Null
            Copy-Item -Path (Join-Path $tempDir "*") -Destination $fallbackSub -Recurse -Force
            Write-Host ("[{0}] + {1} -> {2}" -f (Get-Date -Format "HH:mm:ss"), $ZipFile.Name, $fallbackSub) -ForegroundColor Green
            $agregados++
        }

        $destZip = Join-Path $ProcessedDir $ZipFile.Name
        if (Test-Path $destZip) {
            $stamp = Get-Date -Format "yyyyMMdd_HHmmss"
            $destZip = Join-Path $ProcessedDir ("{0}_{1}{2}" -f [System.IO.Path]::GetFileNameWithoutExtension($ZipFile.Name), $stamp, $ZipFile.Extension)
        }
        Move-Item -Path $ZipFile.FullName -Destination $destZip -Force

        try { [console]::beep(920, 160) } catch {}
    } catch {
        Write-Host ("[{0}] ERROR procesando {1}: {2}" -f (Get-Date -Format "HH:mm:ss"), $ZipFile.Name, $_.Exception.Message) -ForegroundColor Red
    } finally {
        if (Test-Path $tempDir) {
            Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }

    return $agregados
}

function Invoke-ScanOnce {
    $zips = Get-ChildItem -Path $DownloadsDir -Filter "*.zip" -File |
        Where-Object { $_.Name -like "Pedidos_EMP_*.zip" -or $_.Name -like "PED-*.zip" } |
        Sort-Object LastWriteTime

    $total = 0
    foreach ($z in $zips) {
        $total += (Process-ZipFile $z)
    }
    return $total
}

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  ORGANIZADOR DE DESCARGAS EMP -> OPTIMIZACIONES" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ("Descargas vigiladas : {0}" -f $DownloadsDir)
Write-Host ("Carpeta destino     : {0}" -f $OptimizacionesDir)
Write-Host ("ZIPs procesados van : {0}" -f $ProcessedDir)
Write-Host ""

$inicial = Invoke-ScanOnce
if ($Once) {
    Write-Host ("Listo. Pedidos agregados/actualizados: {0}" -f $inicial) -ForegroundColor Yellow
    exit 0
}

Write-Host "Esperando nuevas descargas desde EMP (Ctrl+C para cerrar)..." -ForegroundColor Yellow
while ($true) {
    Start-Sleep -Seconds 3
    Invoke-ScanOnce | Out-Null
}
