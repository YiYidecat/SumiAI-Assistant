# ITU PPAssistant Agent (https://assistant.itu.int/portal/)
## Pre-Launch Web Testing & Security Diagnostic Report (上线前Web测试与诊断报告)

**Date**: July 29, 2026  
**Target Environment**: Production Portal (`https://assistant.itu.int/portal/#/ai-agent`)  
**Auditor**: AI Agentic Assistant  
**Status**: ⚠️ **ACTION REQUIRED BEFORE PRODUCTION LAUNCH**

---

> [!CAUTION]
> **Critical Blockers Detected**: Automated network & security diagnostics revealed critical SSL certificate validation failures on the primary AWS chat backend, missing core runtime JS bundles (HTTP 404), missing HTTP security headers (HSTS, CSP, X-Frame-Options), and dead API endpoints. **Immediate remediation is required prior to public launch.**

---

## 1. Executive Summary

An automated end-to-end web diagnostic scan was conducted against the live ITU PPAssistant Agent application (`https://assistant.itu.int/portal/#/ai-agent`). The test suite evaluated **Frontend Asset Integrity, Network Latency, API Endpoint Availability, SSL/TLS Certificates, Security Headers, and SPA Client Routing**.

### Overall Ratings
- **Frontend SPA Integrity**: 🟠 **Needs Attention** (Runtime JS 404 error)
- **Backend API & Service Health**: 🔴 **Critical Defect** (AWS Backend SSL validation failure & dead endpoints)
- **Security & Headers**: 🔴 **High Risk** (Missing HSTS, CSP, and Clickjacking protection)
- **Performance & Latency**: 🟢 **Good** (Average page response ~130ms - 150ms)

---

## 2. Test Execution Matrix & Empirical Findings

| Test Dimension | Endpoint / Asset URL | Target / Expected | Observed Result | Status | Severity |
|---|---|---|---|---|---|
| **Runtime Bundle** | `/portal/runtime.88bdd13b17ed6a4f4.js` | `HTTP 200` JS Module | `HTTP 404` Not Found | ❌ Fail | 🔴 **High** |
| **AWS Chat API SSL** | `https://34fd5wewyh.execute-api.eu-central-1.amazonaws.com/prod/chat` | Valid TLS Certificate | `SSL: CERTIFICATE_VERIFY_FAILED` (Missing Authority Key Identifier) | ❌ Fail | 🔴 **Critical** |
| **OAuth Revoke API** | `https://assistant.itu.int/api/pp26_oauth_revoke` | `HTTP 200` / `204` | `HTTP 404` Not Found | ❌ Fail | 🟠 **Medium** |
| **NMT Translation API**| `https://www.itu.int/itad/nmtprod/api/pp26` | `HTTP 200` API Response | `HTTP 404` Not Found | ❌ Fail | 🟠 **Medium** |
| **CRM Feedback API** | `https://www.itu.int/crmapp/wp-json/itu/v1/ai-feedback` | `HTTP 401` / `200` | `HTTP 401` Unauthorized | 🟢 Pass (Auth Req) | ℹ️ Info |
| **OAuth Callback API** | `https://assistant.itu.int/api/pp26_oauth_callback` | `HTTP 400` / `200` | `HTTP 400` Bad Request (Missing Code) | 🟢 Pass (Params Req) | ℹ️ Info |
| **Font Asset MIME** | `/portal/Gibson-Regular...woff2` | `font/woff2` | `application/octet-stream` | ⚠️ Warning | 🟡 **Low** |
| **Security Headers** | `https://assistant.itu.int/portal/` | HSTS, CSP, X-Frame-Options | All Security Headers `NULL` / Missing | ❌ Fail | 🔴 **Critical** |
| **SPA Routes** | `/#/ai-agent`, `/#/pp-documents-agent`, `/#/editing-tool`, `/#/translate` | `HTTP 200` Hash Routing | `HTTP 200` Static Index | 🟢 Pass | ℹ️ Info |

---

## 3. Detailed Vulnerability & Defect Breakdown

### 🔴 Defect #1: AWS Chat Backend SSL Certificate Failure (Critical Blocker)
- **Affected URL**: `https://34fd5wewyh.execute-api.eu-central-1.amazonaws.com/prod/chat`
- **Error Trace**: `[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: Missing Authority Key Identifier`
- **Root Cause**: The custom domain or SSL certificate chain attached to the AWS API Gateway (`eu-central-1`) lacks an Authority Key Identifier or is using an untrusted self-signed/intermediate certificate.
- **Impact**: Strict browsers (Chrome, Firefox, Safari) and standard HTTPS clients will reject connection attempts to the AI chat streaming backend, rendering the entire Agent non-functional.

### 🔴 Defect #2: Missing HTTP Security Headers (High Risk)
- **Target URL**: `https://assistant.itu.int/portal/`
- **Missing Headers**:
  - `Strict-Transport-Security` (HSTS): Exposes application to SSL stripping attacks.
  - `X-Frame-Options` / `frame-ancestors`: Allows `https://assistant.itu.int/portal/` to be embedded inside arbitrary `<iframe>` elements (Clickjacking vulnerability).
  - `X-Content-Type-Options: nosniff`: Prevents MIME-type sniffing attacks.
  - `Content-Security-Policy` (CSP): Protects against Cross-Site Scripting (XSS) and unauthorized third-party script injection.
- **Impact**: Non-compliance with enterprise ITU cybersecurity standards and vulnerability to OWASP Top 10 web exploits.

### 🔴 Defect #3: Broken Static Asset (`runtime.js` HTTP 404)
- **Target Asset**: `https://assistant.itu.int/portal/runtime.88bdd13b17ed6a4f4.js`
- **Observation**: `index.html` references this file, but the web server returns `HTTP 404 - The requested content does not exist.`
- **Impact**: Indicates an incomplete deployment build upload (cache mismatch between `index.html` and deployed bundle hashes).

### 🟠 Defect #4: Dead OAuth Revoke & Translation API Endpoints
- **Affected Endpoints**:
  - `https://assistant.itu.int/api/pp26_oauth_revoke` (`HTTP 404`)
  - `https://www.itu.int/itad/nmtprod/api/pp26` (`HTTP 404`)
- **Impact**: Logout token revocation and automated document translation services fail silently.

### 🟡 Defect #5: Incorrect MIME Type for Woff2 Web Fonts
- **Asset**: `Gibson-Regular.3d28e371daffaf9b.woff2`
- **Observed Header**: `Content-Type: application/octet-stream`
- **Recommended Header**: `Content-Type: font/woff2`

---

## 4. Remediation Plan & Action Items for Launch

> [!IMPORTANT]
> Complete the following checklist before promoting the application to public launch.

### 1. Backend & AWS API Fixes
- [ ] **AWS Certificate Manager (ACM)**: Re-issue/re-bind the TLS certificate for `34fd5wewyh.execute-api.eu-central-1.amazonaws.com` ensuring complete trust chain with valid `Authority Key Identifier`.
- [ ] **Reverse Proxy API Alignment**: Fix route mappings on `assistant.itu.int` web server for `/api/pp26_oauth_revoke` and `/itad/nmtprod/api/pp26`.

### 2. Web Server Configuration (Nginx / IIS / F5 Big-IP)
- [ ] Add Security Headers to web server responses:
  ```http
  Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
  X-Frame-Options: SAMEORIGIN
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self' https://34fd5wewyh.execute-api.eu-central-1.amazonaws.com https://*.itu.int; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:;
  ```
- [ ] Add correct MIME mapping for `.woff2` files:
  ```nginx
  types {
      font/woff2  woff2;
  }
  ```

### 3. Frontend Deployment Build Pipeline
- [ ] Clear web server static asset cache and re-deploy `dist/` artifacts ensuring `runtime.88bdd13b17ed6a4f4.js` matches `index.html`.
- [ ] Enable Gzip / Brotli compression for static assets (`main.js` bundle size is 451 KB).

---

## 5. Verification Checklist

- [ ] Re-run `python scratch/test_live_site.py` script.
- [ ] Verify `AWS Prod Chat API` returns valid HTTP status (e.g., `401 Unauthorized` or `405 Method Not Allowed`) without SSL errors.
- [ ] Verify all static assets (`runtime.js`, `main.js`, `styles.css`, `woff2`) return `HTTP 200`.
- [ ] Verify security headers are present using browser Developer Tools (Network tab).
