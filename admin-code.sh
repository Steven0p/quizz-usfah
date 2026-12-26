#!/usr/bin/env bash
# Devlopman sèlman: montre dènye kòd ki pa t ka pati pa imèl la.
cd "$(dirname "$0")" && grep -F '[IMÈL →' .devdb/api.log | tail -1
