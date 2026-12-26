default:
    @just --list

dev:
    pnpm dev

format:
    pnpm format

check:
    pnpm check

test-e2e: check
    pnpm test:browser

build:
    pnpm build

serve: build
    pnpm serve
