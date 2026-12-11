# Salve como publish-prd.ps1 na raiz do repositório e execute: .\publish-prd.ps1
param(
    [string]$CommitMessage = "chore: release para produção"
)

$ErrorActionPreference = "Stop"

function Invoke-Step {
    param([string]$Label, [scriptblock]$Action)
    Write-Host "`n==> $Label" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Falha na etapa: $Label (código $LASTEXITCODE)"
    }
}

try {
    # 1. Garante que estamos na branch dev e salva alterações pendentes
    Invoke-Step "Selecionando branch dev" { git checkout dev }

    $pending = git status --porcelain
    if ($pending) {
        Invoke-Step "Commitando alterações pendentes na dev" {
            git add -A
            git commit -m $CommitMessage
        }
    }

    Invoke-Step "Atualizando e enviando dev para origin/dev" {
        git pull --rebase origin dev
        git push origin dev
    }

    # 2. Atualiza main (PRD) com dev e envia para origin/main
    Invoke-Step "Atualizando branch main (PRD)" {
        git checkout main
        git pull origin main
        git merge dev --no-edit
        git push origin main
    }

    # 3. Publica no GitHub Pages (usa scripts/deploy-gh-pages.js)
    Invoke-Step "Publicando no GitHub Pages" {
        npm run deploy:web
    }

    Write-Host "`nDeploy concluído com sucesso em main e GitHub Pages!" -ForegroundColor Green
}
finally {
    # 4. Sempre retorna para a branch dev, mesmo se alguma etapa falhar
    $currentBranch = git rev-parse --abbrev-ref HEAD 2>$null
    if ($currentBranch -ne "dev") {
        Write-Host "`n==> Retornando para a branch dev..." -ForegroundColor Yellow
        git checkout dev
    }
}