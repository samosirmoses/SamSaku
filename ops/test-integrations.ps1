param(
    [Parameter(Position = 0)]
    [ValidateSet("all", "seed-masters", "telegram-save", "telegram-draft")]
    [string]$Scenario = "all"
)

$ErrorActionPreference = "Stop"
$ApiBase = "http://localhost:18000/v1"
$DevHeaders = @{ "X-Dev-Token" = "992970593fbd52e7ff63907364a3fbe22a8cbf8a84d14daa1b6a1421b3d32b2f" }
$TgHeaders = @{ "X-Telegram-Bot-Api-Secret-Token" = "tg-webhook-secret-2026" }
$UnixNow = [int][double]::Parse((Get-Date -UFormat %s))

function Ensure-Masters {
    Write-Host "`n[1] Memastikan Dompet (BCA, GOPAY, CASH) & Kategori tersedia di Server..." -ForegroundColor Cyan
    $existingAcc = Invoke-RestMethod -Uri "$ApiBase/accounts" -Headers $DevHeaders -Method Get
    $codes = @($existingAcc | ForEach-Object { $_.code })
    foreach ($w in @(
        @{ code = "BCA"; name = "myBCA"; kind = "bank"; opening_date = "2026-01-01"; opening_balance = 8000000 },
        @{ code = "GOPAY"; name = "GoPay"; kind = "ewallet"; opening_date = "2026-01-01"; opening_balance = 1000000 },
        @{ code = "CASH"; name = "Tunai"; kind = "cash"; opening_date = "2026-01-01"; opening_balance = 500000 }
    )) {
        if ($codes -notcontains $w.code) {
            Invoke-RestMethod -Uri "$ApiBase/accounts" -Headers $DevHeaders -Method Post -ContentType "application/json" -Body ($w | ConvertTo-Json) | Out-Null
            Write-Host "  + Dompet dibuat: $($w.name) ($($w.code))" -ForegroundColor Green
        }
    }

    $existingCat = Invoke-RestMethod -Uri "$ApiBase/categories" -Headers $DevHeaders -Method Get
    $catCodes = @($existingCat | ForEach-Object { $_.code })
    foreach ($c in @(
        @{ code = "FOOD"; name = "Makan & minum"; kind = "expense" },
        @{ code = "SHOP"; name = "Belanja"; kind = "expense" },
        @{ code = "TRANS"; name = "Transportasi"; kind = "expense" },
        @{ code = "BILLS"; name = "Tagihan"; kind = "expense" },
        @{ code = "SALARY"; name = "Gaji"; kind = "income" }
    )) {
        if ($catCodes -notcontains $c.code) {
            Invoke-RestMethod -Uri "$ApiBase/categories" -Headers $DevHeaders -Method Post -ContentType "application/json" -Body ($c | ConvertTo-Json) | Out-Null
            Write-Host "  + Kategori dibuat: $($c.name)" -ForegroundColor Green
        }
    }
}

function Test-TelegramSave {
    Write-Host "`n[2] Simulasi Telegram Webhook: Kirim pesan 'kopi kenangan 35k gopay' lalu klik tombol [Simpan]..." -ForegroundColor Cyan
    $updId = Get-Random -Minimum 10000 -Maximum 99999
    $msgBody = @{
        update_id = $updId
        message = @{
            date = $UnixNow
            from = @{ id = 123456789 }
            chat = @{ id = 123456789; type = "private" }
            text = "kopi kenangan 35k gopay"
        }
    } | ConvertTo-Json -Depth 6

    $reply = Invoke-RestMethod -Uri "$ApiBase/webhooks/telegram" -Headers $TgHeaders -Method Post -ContentType "application/json" -Body $msgBody
    Write-Host "  Balasan Bot Telegram: $($reply.text)" -ForegroundColor Yellow
    $btn = $reply.reply_markup.inline_keyboard[0][0]
    Write-Host "  Tombol Inline muncul: [$($btn.text)] (callback: $($btn.callback_data))" -ForegroundColor Green

    $cbBody = @{
        callback_query = @{
            id = "cb-$updId"
            from = @{ id = 123456789 }
            message = @{ message_id = 501; chat = @{ id = 123456789; type = "private" } }
            data = $btn.callback_data
        }
    } | ConvertTo-Json -Depth 6

    $cbReply = Invoke-RestMethod -Uri "$ApiBase/webhooks/telegram" -Headers $TgHeaders -Method Post -ContentType "application/json" -Body $cbBody
    Write-Host "  Hasil klik [Simpan]: $($cbReply.text)" -ForegroundColor Green
}

function Test-TelegramDraft {
    Write-Host "`n[3] Simulasi Telegram Webhook (Tanpa Nama Dompet): 'makan siang nasi padang 48k' -> Masuk menu Perlu Ditinjau..." -ForegroundColor Cyan
    $updId = Get-Random -Minimum 100000 -Maximum 999999
    $msgBody = @{
        update_id = $updId
        message = @{
            date = $UnixNow
            from = @{ id = 123456789 }
            chat = @{ id = 123456789; type = "private" }
            text = "makan siang nasi padang 48k"
        }
    } | ConvertTo-Json -Depth 6

    $reply = Invoke-RestMethod -Uri "$ApiBase/webhooks/telegram" -Headers $TgHeaders -Method Post -ContentType "application/json" -Body $msgBody
    Write-Host "  Balasan Bot Telegram:`n$($reply.text)" -ForegroundColor Yellow
}

Ensure-Masters
switch ($Scenario) {
    "seed-masters" { }
    "telegram-save" { Test-TelegramSave }
    "telegram-draft" { Test-TelegramDraft }
    "all" {
        Test-TelegramSave
        Test-TelegramDraft
    }
}
Write-Host "`nSelesai! Silakan segarkan dashboard http://localhost:3000 untuk melihat hasilnya." -ForegroundColor Cyan
