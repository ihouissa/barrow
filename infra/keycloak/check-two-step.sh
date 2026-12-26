#!/bin/bash
# Drives the real Keycloak browser login (auth-code + PKCE) over HTTP and shows where the user lands.
# People with the two_step role are sent to set up an authenticator app; everybody else gets an authorization code.
# Usage: infra/keycloak/check-two-step.sh <email>
KC=http://127.0.0.1:6780/realms/barrow/protocol/openid-connect
JAR=$(mktemp)
CH=$(python3 -c "import base64,hashlib,os;v=base64.urlsafe_b64encode(os.urandom(32)).rstrip(b'=');print(base64.urlsafe_b64encode(hashlib.sha256(v).digest()).rstrip(b'=').decode())")
PAGE=$(curl -s -c $JAR -b $JAR "$KC/auth?client_id=barrow-console&response_type=code&scope=openid&redirect_uri=http://localhost:6710/cb&code_challenge=$CH&code_challenge_method=S256&state=s")
ACTION=$(echo "$PAGE" | python3 -c "import sys,re,html;m=re.search(r'action=\"([^\"]+)\"',sys.stdin.read());print(html.unescape(m.group(1)))")
RESP=$(curl -s -i -c $JAR -b $JAR -X POST "$ACTION" --data-urlencode "username=$1" --data-urlencode 'password=Barrow-Site-1!' --data-urlencode credentialId=)
echo "$RESP" | head -1
echo "$RESP" | grep -i '^location:' | cut -c1-90
echo "$RESP" | grep -oiE 'Mobile Authenticator Setup|kc-totp-secret-key|Scan barcode|totp' | sort -u | head -3
rm -f $JAR
