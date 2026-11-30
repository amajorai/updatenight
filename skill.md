# Hardened VPS Setup: Dokploy + Cloudflare Tunnel

Step-by-step guide to provision a production-ready Ubuntu server with Docker Swarm, Dokploy (or Coolify), Cloudflare Tunnels or Tailscale, and full OS hardening. No project-specific values — everything uses `<placeholders>`.

---

## Before You Start — Answer These Questions

Work through these before running a single command. Your answers determine which steps apply to you.

### 1. Cloud provider?

| Choice | Impact |
|--------|--------|
| **AWS Lightsail** | Provider firewall in Networking tab (Step 3) |
| **DigitalOcean** | Cloud Firewalls under Networking (Step 3) |
| **Hetzner** | Firewall in Cloud Console (Step 3) |
| **Other** | Follow the generic pattern in Step 3 |

### 2. PaaS platform?

| Choice | Impact |
|--------|--------|
| **Dokploy** (recommended) | Default port 3000, remap in Step 13 |
| **Coolify** | Default port 8000, remap in Step 13 |

### 3. How do you want to secure remote access to the dashboard?

| Choice | When to use | Steps needed |
|--------|------------|-------------|
| **Cloudflare Tunnel + Access** (recommended) | You have a domain on Cloudflare | Steps 14–16 |
| **Tailscale** | You don't want to depend on Cloudflare, or want SSH + dashboard access via one tool | Step 14-alt |
| **Both** | Maximum isolation — Tailscale for SSH, Cloudflare Tunnel for the dashboard | Steps 14–16 + Step 14-alt |

### 4. How do you want to serve app traffic?

| Choice | Impact |
|--------|--------|
| **Cloudflare proxied A records** (recommended) | Cloudflare CDN + DDoS protection, hides server IP, simpler | Steps 17, 19 |
| **Cloudflare Tunnel for app too** | Server IP completely hidden, no A records needed | Step 16 |

### 5. Do you have a static IP for SSH allowlisting?

- **Yes** → restrict UFW and provider firewall SSH rules to that IP only (most secure)
- **No** → use Tailscale instead of IP allowlisting (Step 14-alt), or allowlist a range and accept slightly broader exposure

### 6. CI/CD platform?

| Choice | Impact |
|--------|--------|
| **GitHub Actions** | Use the workflow template in Step 18 |
| **GitLab CI / other** | Same `curl` command, adapt the YAML syntax |

---

## Target Architecture

```mermaid
flowchart LR
    subgraph internet["Internet"]
        USER["Browser / CI"]
    end

    subgraph cf["Cloudflare"]
        CFCDN["CDN + Proxy\n<app-domain> A records"]
        CFTUN_DASH["Tunnel\n<dashboard-domain>"]
        CFTUN_APP["Tunnel\n<app-domain> (optional)"]
        CFA["Access Policy\n(dashboard protection)"]
    end

    subgraph vps["VPS (Ubuntu 22.04)"]
        direction TB
        TR["Traefik\n:80 / :443"]
        CFD_DASH["cloudflared\n(dashboard tunnel)"]
        CFD_APP["cloudflared\n(app tunnel — optional)"]
        DASH["Dokploy / Coolify\n:3000"]
        APP["Your App\n:PORT"]
        DB["Databases\ninternal only"]
    end

    USER -->|"app traffic"| CFCDN
    USER -->|"dashboard"| CFTUN_DASH

    CFCDN --> TR
    CFTUN_DASH <-->|"encrypted"| CFD_DASH
    CFTUN_APP <-->|"encrypted"| CFD_APP

    CFA --> CFTUN_DASH

    CFD_DASH --> TR
    CFD_APP --> TR

    TR --> DASH
    TR --> APP
    APP --- DB
```

**Key principle:** The PaaS dashboard (Dokploy/Coolify) is never exposed on a public port. It's only reachable through the Cloudflare Tunnel, which is gated by a Cloudflare Access policy. App traffic flows through Cloudflare's CDN with Traefik handling TLS via Let's Encrypt.

---

## Defense-in-Depth: Port Exposure Model

Three independent layers control what the internet can reach. Each layer must be configured — any single layer left open is a gap.

```mermaid
flowchart TD
    subgraph L1["Layer 1 — Provider Firewall (cloud console)"]
        P["Allow: 80, 443, &lt;SSH_PORT&gt;\nBlock: everything else including 3000, 5432, 27017"]
    end
    subgraph L2["Layer 2 — UFW (OS firewall)"]
        U["Same allowlist as Layer 1\nSSH restricted to your IP only"]
    end
    subgraph L3["Layer 3 — Docker iptables + service config"]
        D["Containers talk on internal overlay network\nPaaS dashboard never bound to 0.0.0.0\nDatabases internal-only, no published port"]
    end
    L1 --> L2 --> L3
```

| Port | Provider FW | UFW | Docker | Notes |
|------|------------|-----|--------|-------|
| 22 | **Block** | **Block** | — | Default SSH — never open, even at provisioning if possible |
| `<SSH_PORT>` | Allow | Allow (your IP only) | — | Custom non-standard SSH port |
| 80 | Allow | Allow | Docker-managed | HTTP — needed for ACME challenge |
| 443 | Allow | Allow | Docker-managed | HTTPS |
| 3000 / 8000 | **Block** | **Block** | Remapped | Dokploy/Coolify default — remap to `<DOKPLOY_PORT>` after install |
| `<DOKPLOY_PORT>` | **Block** | **Block** | Published | Non-default dashboard port — still blocked externally; tunnel is the access path |
| 5432 | **Block** | **Block** | Internal only | PostgreSQL |
| 27017 | **Block** | **Block** | Internal only | MongoDB |
| 6379 | **Block** | **Block** | Internal only | Redis |
| Any other app port | **Block** | **Block** | Internal only | Only Traefik should face the internet |

---

## Prerequisites

- Ubuntu 22.04 LTS VPS (AWS Lightsail, DigitalOcean, Hetzner, etc.)
- A static public IP
- A domain in Cloudflare (DNS managed by Cloudflare)
- SSH key pair — store the private key in a password manager (Bitwarden, 1Password)
- Cloudflare account with Zero Trust enabled (free tier works)

---

## Step 1 — Initial Server Access

Almost all cloud providers set port 22 in their firewall by default and don't let you change it at provisioning time. You must connect on 22 first, then do the port migration from inside an active session. **Do not close that session until you've verified the new port works.**

```bash
ssh -i <key.pem> ubuntu@<server-ip>
```

If your key needs correct permissions:

```bash
chmod 600 <key.pem>
```

Update everything before touching anything else:

```bash
sudo apt update && sudo apt full-upgrade -y && sudo reboot
```

Reconnect after reboot — still on port 22 for now.

> **Emergency recovery:** Every major provider has a browser-based console you can use if SSH becomes unreachable. Find it before you need it:
> - **Lightsail** → instance page → "Connect using SSH" (orange button)
> - **DigitalOcean** → droplet → "Access" tab → "Launch Droplet Console"
> - **Hetzner** → server → "Console" button (top right)
>
> These consoles bypass SSH entirely. If you get locked out, use the console to fix the config.

---

## Step 2 — Port Strategy: Change All Default Ports

Default ports are a gift to automated scanners. Change them before anything else.

### SSH: move off port 22

Port 22 receives constant brute-force and credential-stuffing traffic from botnets. Moving to a non-standard port drops that noise to near zero. It is not "security through obscurity" — you still require key auth — it's reducing attack surface so your logs stay readable and fail2ban has less work to do.

Pick any port in `1024–65535` that isn't used by another service. Avoid well-known alternates like `2222` (also heavily scanned). Something in the `30000–50000` range is quiet.

### PaaS dashboard: change the default port and never expose it publicly

Dokploy defaults to port 3000, Coolify to 8000. Both are well-known defaults that scanners probe. After install, remap the published port to a non-standard `<DOKPLOY_PORT>` (Step 13) so that even if the provider or UFW firewall has a gap, the port isn't a known target. The Cloudflare Tunnel (Step 14) is the only intended access path — the published port exists only as an emergency fallback during initial setup and should be blocked at the provider firewall (Step 3) and UFW (Step 5).

### Databases: keep them internal-only

MongoDB (27017), PostgreSQL (5432), Redis (6379) should have no published Docker port (`-p` flag). They communicate exclusively on the internal Docker overlay network. Block these at the provider firewall as a belt-and-suspenders measure.

---

## Critical: Order of Operations for SSH Port Migration

Getting the order wrong is how you get locked out. UFW must be configured before the provider firewall changes, and sshd must be tested before it's reloaded. The correct sequence — followed exactly in Steps 3–5:

```mermaid
flowchart TD
    A["1. Write SSH hardened.conf\n(new port, don't reload yet)"]
    B["2. Add new port to UFW rules\n(don't ENABLE ufw yet)"]
    C["3. Add new SSH port to provider firewall\nKEEP port 22 open for now"]
    D["4. sudo sshd -t\n(test config — fix any errors before continuing)"]
    E["5. sudo systemctl reload ssh"]
    F["6. Open a SECOND terminal\nSSH in on the new port — verify it works"]
    G{"Works?"}
    H["7. Enable UFW\nsudo ufw enable"]
    I["8. Open THIRD terminal\nSSH in again — verify UFW doesn't block you"]
    J["9. Remove port 22 from provider firewall"]
    K["Done — port 22 is fully closed"]
    FIX["Fix config, repeat from step 4\nDO NOT close the working session"]

    A --> B --> C --> D --> E --> F --> G
    G -->|yes| H --> I --> J --> K
    G -->|no| FIX
```

> **Do not close your original session at any point until Step 9 is done and confirmed.** If something goes wrong, your original session on port 22 is still active and you can fix it. Closing it prematurely is the primary lockout cause.

---

## Step 3 — Provider-Level Firewall

This is the outermost layer — it drops packets before they reach the OS. Configure it in your cloud provider's console. Do not rely on UFW alone.

> Provider firewalls and UFW are independent. Both must be configured. Follow the order in the flowchart above — **add the new SSH port here while keeping port 22 open**. You remove port 22 only after UFW is configured and the new port is verified working (Step 9 in the flowchart).

### AWS Lightsail

In the Lightsail console → your instance → **Networking** tab → **IPv4 Firewall**.

**Phase 1 — during migration (keep port 22 until Step 5 is done):**

| Application | Protocol | Port | Source |
|-------------|----------|------|--------|
| SSH | TCP | 22 | Any (default — leave it for now) |
| Custom | TCP | `<SSH_PORT>` | `<your-ip>/32` |
| HTTP | TCP | 80 | Any |
| HTTPS | TCP | 443 | Any |

**Phase 2 — after new port is verified and UFW is enabled:**

Delete the port 22 rule. Final state:

| Application | Protocol | Port | Source |
|-------------|----------|------|--------|
| Custom | TCP | `<SSH_PORT>` | `<your-ip>/32` |
| HTTP | TCP | 80 | Any |
| HTTPS | TCP | 443 | Any |

Repeat both phases for the **IPv6 Firewall** tab. Remove any other pre-existing rules.

> Lightsail's firewall is separate from EC2 Security Groups and from UFW — all three are independent layers.

### DigitalOcean

**Networking → Firewalls → Create Firewall**, then attach it to your droplet.

**Phase 1 inbound rules (keep port 22 during migration):**

| Type | Protocol | Port | Sources |
|------|----------|------|---------|
| SSH | TCP | 22 | All (temporary) |
| Custom | TCP | `<SSH_PORT>` | `<your-ip>` |
| HTTP | TCP | 80 | All IPv4, All IPv6 |
| HTTPS | TCP | 443 | All IPv4, All IPv6 |

**Phase 2** — remove the port 22 rule after UFW is verified.

Outbound rules: leave the defaults (allow all outbound).

> DO Cloud Firewalls apply at the hypervisor level — packets never reach the droplet if blocked here.

### Hetzner

**Firewall → Create Firewall**, apply to your server.

**Phase 1 inbound rules:**

```
TCP  22           Source: 0.0.0.0/0, ::/0   ← temporary, remove in phase 2
TCP  <SSH_PORT>   Source: <your-ip>/32
TCP  80           Source: 0.0.0.0/0, ::/0
TCP  443          Source: 0.0.0.0/0, ::/0
```

**Phase 2** — delete the port 22 rule after UFW is verified.

### Generic / other providers

The pattern everywhere:
1. Default deny all inbound
2. **Phase 1:** Allow 22 (temporary) + `<SSH_PORT>` from your IP + 80 + 443
3. Configure UFW and verify new SSH port (Steps 4–5)
4. **Phase 2:** Remove port 22 rule

---

## Step 4 — SSH Hardening

> **Your original port 22 session must stay open throughout this step.** Do not close it until you confirm the new port works in a separate terminal.

Create a drop-in config at `/etc/ssh/sshd_config.d/hardened.conf` so it survives package updates to the base `sshd_config`:

```bash
sudo tee /etc/ssh/sshd_config.d/hardened.conf > /dev/null <<'EOF'
Port <SSH_PORT>
PermitRootLogin no
PasswordAuthentication no
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowTcpForwarding no
AllowUsers <your-username>
ClientAliveInterval 300
ClientAliveCountMax 2
Ciphers aes256-gcm@openssh.com,chacha20-poly1305@openssh.com,aes128-gcm@openssh.com
MACs hmac-sha2-256-etm@openssh.com,hmac-sha2-512-etm@openssh.com
KexAlgorithms curve25519-sha256,diffie-hellman-group16-sha512
EOF
```

What each setting does:

| Setting | Value | Effect |
|---------|-------|--------|
| `Port` | `<SSH_PORT>` | Non-default port, eliminates automated scan noise |
| `PermitRootLogin` | `no` | Root login blocked entirely |
| `PasswordAuthentication` | `no` | Key-only — passwords not accepted |
| `MaxAuthTries` | `3` | Brute-force deterrent before ban |
| `LoginGraceTime` | `30` | Short auth window, drops slow probes |
| `X11Forwarding` | `no` | No X11 tunneling |
| `AllowTcpForwarding` | `no` | No arbitrary TCP tunneling through SSH |
| `AllowUsers` | `<your-username>` | Whitelist — only this user may authenticate |
| `ClientAliveInterval/CountMax` | `300 / 2` | Drops idle sessions after 10 minutes |
| `Ciphers` | aes256-gcm, chacha20-poly1305, aes128-gcm | Modern symmetric ciphers only |
| `MACs` | hmac-sha2-256-etm, hmac-sha2-512-etm | ETM-mode MACs only (encrypt-then-MAC) |
| `KexAlgorithms` | curve25519-sha256, dh-group16-sha512 | Strong key exchange algorithms only |

Test the config syntax before reloading — a bad config prevents sshd from starting:

```bash
sudo sshd -t
```

Fix any errors before continuing. Only reload once the test passes:

```bash
sudo systemctl reload ssh
```

**Open a second terminal** and verify you can connect on the new port — do this before closing the original session:

```bash
ssh -i <key.pem> -p <SSH_PORT> <your-username>@<server-ip>
```

If it connects, proceed to Step 5. If it fails, diagnose from your still-open original session:

```bash
sudo systemctl status ssh       # is sshd running?
sudo journalctl -u ssh -n 20    # any startup errors?
sudo sshd -T | grep port        # which port is sshd actually on?
```

---

## Step 5 — UFW Firewall

> **Critical:** Add all rules BEFORE running `ufw enable`. Enabling UFW with default-deny before adding your SSH rule immediately cuts your connection — this is the most common lockout cause.

```bash
sudo apt install -y ufw

# Set defaults first
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw default deny routed

# Add SSH rule BEFORE enabling — port 22 still open at provider level as safety net
sudo ufw allow from <your-ip> to any port <SSH_PORT> proto tcp

# HTTP/HTTPS
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

Verify the rules look correct before enabling:

```bash
sudo ufw show added
```

Confirm your SSH port and IP are listed. Only then enable:

```bash
sudo ufw enable
sudo ufw status verbose
```

**Open a third terminal** and confirm you can still SSH in on `<SSH_PORT>` with UFW active. If you get blocked, your original session is still alive — use it:

```bash
sudo ufw status verbose          # check what's active
sudo ufw allow <SSH_PORT>/tcp    # emergency: open to all IPs temporarily
```

Once all three terminals confirm access, go back to the provider console and remove the port 22 rule (Phase 2 from Step 3). Port 22 is now closed at every layer.

> **Docker + UFW caveat:** Docker writes its own iptables rules and bypasses UFW for published container ports. This is expected — your PaaS dashboard is never published to `0.0.0.0`, so it stays unreachable. UFW is your SSH and backstop layer.

Managing SSH allowlist later:

```bash
sudo ufw allow from <new-ip> to any port <SSH_PORT> proto tcp
sudo ufw delete allow from <old-ip> to any port <SSH_PORT> proto tcp
```

---

## Step 6 — fail2ban

```bash
sudo apt install -y fail2ban
```

Create a local override (the default `jail.conf` gets overwritten on package upgrades):

```bash
sudo tee /etc/fail2ban/jail.local > /dev/null <<'EOF'
[DEFAULT]
bantime  = 3600
findtime = 600
maxretry = 3

[sshd]
enabled  = true
port     = <SSH_PORT>
filter   = sshd
logpath  = /var/log/auth.log
maxretry = 3
bantime  = 3600
findtime = 600
EOF

sudo systemctl enable --now fail2ban
sudo fail2ban-client status
```

| Setting | Value | Meaning |
|---------|-------|---------|
| `bantime` | 3600 s | IP banned for 1 hour |
| `findtime` | 600 s | Failure window is 10 minutes |
| `maxretry` | 3 | 3 failures within 10 minutes → ban |

Useful commands:

```bash
sudo fail2ban-client status sshd     # see banned IPs and counts
sudo fail2ban-client unban <ip>      # manually lift a ban
```

---

## Step 7 — Kernel Hardening (sysctl)

```bash
sudo tee /etc/sysctl.d/99-hardening.conf > /dev/null <<'EOF'
# SYN flood protection
net.ipv4.tcp_syncookies = 1
net.ipv4.tcp_max_syn_backlog = 2048
net.ipv4.tcp_synack_retries = 2

# ICMP redirect / source route attacks
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.default.accept_source_route = 0

# Anti-spoofing (reverse path filtering)
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1

# Smurf / bogus error attacks
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.icmp_ignore_bogus_error_responses = 1

# Memory and privilege protection
kernel.randomize_va_space = 2      # full ASLR
kernel.yama.ptrace_scope = 1       # ptrace restricted to direct parent
kernel.kptr_restrict = 2           # hide kernel pointers from all users
kernel.dmesg_restrict = 1          # non-root cannot read dmesg
fs.suid_dumpable = 0               # no core dumps from setuid processes

# Filesystem hardening
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.protected_fifos = 1
fs.protected_regular = 2

# Required for Docker networking — do not remove
net.ipv4.ip_forward = 1
EOF

sudo sysctl --system
```

---

## Step 8 — Core Dump Prevention

```bash
sudo tee -a /etc/security/limits.conf > /dev/null <<'EOF'
* hard core 0
* soft core 0
EOF
```

`fs.suid_dumpable = 0` in the sysctl config above also prevents setuid processes from dumping. Both are needed for full coverage.

---

## Step 9 — AppArmor

Ubuntu 22.04 ships with AppArmor active. Verify:

```bash
sudo apparmor_status | head -5
```

You should see `apparmor module is loaded` and profiles in enforce mode. Docker's `docker-default` AppArmor profile is applied to all containers automatically — no additional configuration needed for the baseline.

---

## Step 10 — auditd

```bash
sudo apt install -y auditd audispd-plugins
sudo systemctl enable --now auditd
sudo auditctl -l   # confirm running (no rules = kernel defaults only)
```

Useful queries:

```bash
sudo ausearch -m LOGIN              # all login events
sudo ausearch -m EXECVE -ts today   # commands run today
sudo aureport --summary             # high-level report
```

---

## Step 11 — Unattended Security Upgrades

```bash
sudo apt install -y unattended-upgrades

sudo tee /etc/apt/apt.conf.d/20auto-upgrades > /dev/null <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
```

Edit `/etc/apt/apt.conf.d/50unattended-upgrades` — enable security origins only, leave `-updates`/`-proposed`/`-backports` commented out:

```
Unattended-Upgrade::Allowed-Origins {
    "${distro_id}:${distro_codename}";
    "${distro_id}:${distro_codename}-security";
    "${distro_id}ESMApps:${distro_codename}-apps-security";
    "${distro_id}ESM:${distro_codename}-infra-security";
};
```

Check the log after 24h:

```bash
sudo tail -30 /var/log/unattended-upgrades/unattended-upgrades.log
```

If you see `installArchives() failed`, run `sudo apt-get -f install` to resolve held-back packages.

---

## Step 12 — Install Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker
docker --version
```

Initialize Docker Swarm (single-node):

```bash
sudo docker swarm init --advertise-addr <server-ip>
```

---

## Step 13 — Install Dokploy

```bash
curl -sSL https://dokploy.com/install.sh | sh
```

Dokploy installs itself as a Docker Swarm service and publishes on port 3000 by default. Immediately remap it to a non-standard port so it's not a known target:

```bash
# Move Dokploy off the default port 3000
sudo docker service update \
  --publish-rm 3000:3000 \
  --publish-add <DOKPLOY_PORT>:3000 \
  dokploy
```

Pick `<DOKPLOY_PORT>` the same way as the SSH port — something non-standard in the `30000–50000` range. This port remains blocked at the provider firewall and UFW; the Cloudflare Tunnel connects to Dokploy by container name internally, so the published port is only for emergency local access.

Access it during initial setup **only via SSH tunnel** — never open the port publicly:

```bash
# SSH tunnel for first-time dashboard setup
ssh -i <key.pem> -p <SSH_PORT> -L 3000:localhost:<DOKPLOY_PORT> <your-username>@<server-ip>
# then open http://localhost:3000 in your browser
```

After the Cloudflare Tunnel is live (Step 14), you never need the port again.

> **Coolify alternative:** `curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash`. Coolify defaults to port 8000. Apply the same remap: `sudo docker service update --publish-rm 8000:8000 --publish-add <COOLIFY_PORT>:8000 coolify`. Everything from Step 14 onward is identical.

---

## Step 14 — Cloudflare Tunnel for the Dashboard

### 14a — Create the tunnel in Cloudflare Zero Trust

1. **Zero Trust → Networks → Tunnels → Create tunnel**
2. Connector: **Cloudflared**, name it `<project>-dashboard`
3. Copy the tunnel token

### 14b — Run cloudflared as a Docker Swarm service

Do **not** install `cloudflared` as a system binary. Run it inside Swarm so it's on `dokploy-network` and can reach Traefik by container name:

```bash
sudo docker service create \
  --name cloudflared-dashboard \
  --network dokploy-network \
  --replicas 1 \
  --restart-condition on-failure \
  cloudflare/cloudflared:latest \
  tunnel --no-autoupdate run --token <TUNNEL_TOKEN>
```

### 14c — Configure the public hostname in Cloudflare

Zero Trust → Tunnels → your tunnel → **Public Hostname**:

| Field | Value |
|-------|-------|
| Subdomain | `ctrl` (or your choice) |
| Domain | `<your-domain>` |
| Type | HTTP |
| URL | `dokploy:3000` |

### 14d — Add Traefik dynamic config for the dashboard hostname

```bash
sudo tee /etc/dokploy/traefik/dynamic/dashboard.yml > /dev/null <<'EOF'
http:
  routers:
    dashboard-router:
      rule: Host(`<dashboard-subdomain>.<your-domain>`)
      service: dashboard-service
      entryPoints:
        - web
  services:
    dashboard-service:
      loadBalancer:
        servers:
          - url: http://dokploy:3000
        passHostHeader: true
EOF
```

Traefik watches `dynamic/` and picks this up within seconds.

---

## Step 15 — Cloudflare Access Policy (lock the dashboard)

1. **Zero Trust → Access → Applications → Add an application**
2. Type: **Self-hosted**
3. Application domain: `<dashboard-subdomain>.<your-domain>`
4. Policy: require login (email OTP, Google, GitHub — your choice)
5. Save

Now the dashboard requires Cloudflare Access authentication before any request reaches your server.

### 15a — Create a service token for CI/CD

1. **Zero Trust → Access → Service Auth → Create Service Token**
2. Name it `github-actions` (or `ci`)
3. Copy the **Client ID** and **Client Secret** → add to GitHub repo secrets as `CF_CLIENT_ID` and `CF_CLIENT_SECRET`

---

## Step 16 — Cloudflare Tunnel for App Traffic (optional)

Routes app traffic through a second tunnel instead of proxied A records — hides your server IP entirely.

```bash
# Create a second tunnel in Zero Trust, then:
sudo docker service create \
  --name cloudflared-app \
  --network dokploy-network \
  --replicas 1 \
  --restart-condition on-failure \
  cloudflare/cloudflared:latest \
  tunnel --no-autoupdate run --token <APP_TUNNEL_TOKEN>
```

Configure public hostnames in Zero Trust pointing to your app containers via Traefik. If you prefer proxied A records, skip this step — just point DNS A records at `<server-ip>` with the orange cloud enabled.

---

## Step 14-alt — Tailscale (alternative or complement to Cloudflare Tunnel)

Use Tailscale if you want a private overlay network for SSH and dashboard access without depending on Cloudflare, or if you don't have a static IP to allowlist in UFW.

**Tailscale vs Cloudflare Tunnel:**

| | Tailscale | Cloudflare Tunnel |
|---|---|---|
| Access method | WireGuard VPN — device must be on the tailnet | Public HTTPS URL gated by Access policy |
| SSH | Replaces IP allowlisting entirely — SSH over tailnet IP | Not designed for SSH |
| Dashboard | Access via tailnet IP:port | Access via public subdomain with SSO |
| Requires domain | No | Yes |
| Requires Cloudflare | No | Yes |
| Best for | SSH + internal tool access | Public-facing dashboard with team SSO |

They're complementary — use Tailscale for SSH, Cloudflare Tunnel for the dashboard.

### Install Tailscale

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Authenticate via the URL printed in the terminal. Once connected, your server gets a stable tailnet IP (e.g. `100.x.x.x`) and a MagicDNS hostname (e.g. `my-server.tail1234.ts.net`).

### SSH over Tailscale instead of public IP

Update UFW to allow SSH from the Tailscale subnet instead of a fixed IP:

```bash
# Allow SSH from anywhere on your tailnet
sudo ufw allow from 100.64.0.0/10 to any port <SSH_PORT> proto tcp

# Remove the public IP rule if you no longer need it
sudo ufw delete allow from <your-ip> to any port <SSH_PORT> proto tcp
```

Update the provider firewall the same way — remove the SSH rule for your public IP, or remove it entirely if all SSH will go through Tailscale. You can also lock down the provider firewall to deny port `<SSH_PORT>` from the public internet entirely and only allow it from Tailscale's CIDR.

Connect via tailnet hostname:

```bash
ssh -i <key.pem> -p <SSH_PORT> ubuntu@my-server.tail1234.ts.net
```

### Dashboard access over Tailscale

With Tailscale running, access Dokploy via the tailnet IP without any public exposure:

```bash
http://100.x.x.x:<DOKPLOY_PORT>
```

This completely bypasses the need for a Cloudflare Tunnel for the dashboard — the port only listens on the Tailscale interface. Combine with `--advertise-tags` and ACL rules in the Tailscale admin console to restrict which devices on the tailnet can reach the server.

### Tailscale SSH (optional — replaces key management)

Tailscale can manage SSH authentication entirely, removing the need for PEM keys:

```bash
sudo tailscale up --ssh
```

This lets authorized tailnet devices SSH in using their Tailscale identity, with optional session recording. If you enable this, you can disable `PasswordAuthentication` and key-based auth in sshd and rely entirely on Tailscale for authentication.

---

## Step 17 — Traefik Routing for App Services

Dokploy places Traefik config at `/etc/dokploy/traefik/`. Add one file per hostname in `dynamic/`:

```bash
# API service
sudo tee /etc/dokploy/traefik/dynamic/api.yml > /dev/null <<'EOF'
http:
  routers:
    api-router:
      rule: Host(`api.<your-domain>`)
      entryPoints:
        - web
      service: api-service
  services:
    api-service:
      loadBalancer:
        servers:
          - url: http://<your-api-container-name>:<port>
        passHostHeader: true
EOF

# HTTP → HTTPS redirect middleware
sudo tee /etc/dokploy/traefik/dynamic/middlewares.yml > /dev/null <<'EOF'
http:
  middlewares:
    redirect-to-https:
      redirectScheme:
        scheme: https
        permanent: true
EOF
```

> When Cloudflare proxies your A records, TLS terminates at Cloudflare's edge. Traefik only needs HTTP (port 80) for those routes. For non-proxied routes, use the `websecure` entrypoint + Let's Encrypt.

---

## Step 18 — GitHub Actions Deploy Pipeline

> GitHub bills hosted runners for a private repository. Update Night itself does not use this step: it requests deploys with `scripts/deploy.sh` and runs its checks inside the Docker builds on the host (see `DEPLOYMENT.md`). Use the workflow below only for a public repository or on a runner you host.

`.github/workflows/deploy.yml`:

```yaml
name: Deploy

on:
  push:
    branches: [master]

concurrency:
  group: deploy-${{ github.ref }}
  cancel-in-progress: true

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger Dokploy deploy
        run: |
          curl -sf -X POST \
            -H "x-api-key: $DOKPLOY_AUTH_TOKEN" \
            -H "CF-Access-Client-Id: $CF_CLIENT_ID" \
            -H "CF-Access-Client-Secret: $CF_CLIENT_SECRET" \
            -H "Content-Type: application/json" \
            -d '{"0":{"json":{"applicationId":"<APP_ID>","titleLog":"GitHub Actions","descriptionLog":"Push to master"}}}' \
            "$DOKPLOY_URL/api/trpc/application.deploy?batch=1"
        env:
          DOKPLOY_URL: ${{ secrets.DOKPLOY_URL }}
          DOKPLOY_AUTH_TOKEN: ${{ secrets.DOKPLOY_AUTH_TOKEN }}
          CF_CLIENT_ID: ${{ secrets.CF_CLIENT_ID }}
          CF_CLIENT_SECRET: ${{ secrets.CF_CLIENT_SECRET }}
```

Required GitHub repo secrets:

| Secret | Value |
|--------|-------|
| `DOKPLOY_URL` | `https://<dashboard-subdomain>.<your-domain>` |
| `DOKPLOY_AUTH_TOKEN` | API key from Dokploy → Settings → API |
| `CF_CLIENT_ID` | Service token Client ID from Step 15a |
| `CF_CLIENT_SECRET` | Service token Client Secret from Step 15a |

The `CF-Access-Client-Id/Secret` headers let `curl` pass through the Cloudflare Access policy without a browser session.

---

## Step 19 — DNS Setup

In Cloudflare DNS for your zone:

| Record | Type | Proxied | Target |
|--------|------|---------|--------|
| `app.<your-domain>` | A | Yes (orange cloud) | `<server-ip>` |
| `api.<your-domain>` | A | Yes (orange cloud) | `<server-ip>` |
| `<dashboard-subdomain>.<your-domain>` | — | Tunnel (auto) | — |

Dashboard hostname is registered by the Cloudflare Tunnel automatically — no manual DNS record needed.

---

## Step 20 — Disk Maintenance

Docker build cache accumulates over time:

```bash
sudo docker builder prune -af      # clear build cache
sudo docker image prune -f         # remove dangling images
sudo docker container prune -f     # remove stopped containers
sudo docker volume prune -f        # remove unused volumes — verify first
```

---

## Verification Checklist

```mermaid
flowchart TD
    A["Provider firewall: only 80, 443, SSH_PORT open?"]
    B["SSH on new port works from second terminal?"]
    C["Port 22 refused? ssh -p 22 server-ip"]
    D["UFW: default deny + SSH restricted to your IP?"]
    E["fail2ban sshd jail active?"]
    F["sysctl hardening applied?\nsudo sysctl net.ipv4.tcp_syncookies"]
    G["AppArmor enforcing?\nsudo apparmor_status"]
    H["auditd running?\nsudo systemctl status auditd"]
    I["Unattended upgrades enabled?"]
    J["Port 3000 NOT reachable publicly?\ncurl http://server-ip:3000 must fail"]
    K["Dashboard requires CF Access login?"]
    L["GitHub Actions deploy triggers OK?"]
    M["App live at https://app.domain?"]
    N["TLS cert issued? Traefik acme.json populated"]

    A --> B --> C --> D --> E --> F --> G --> H --> I --> J --> K --> L --> M --> N
```

### Quick verification commands

```bash
# Provider firewall — run these from your LOCAL machine, not the server
nc -zv <server-ip> 22              # must fail — default SSH never open
nc -zv <server-ip> 3000            # must fail — Dokploy default port, remapped
nc -zv <server-ip> <DOKPLOY_PORT>  # must fail — non-default port, still blocked
nc -zv <server-ip> 5432            # must fail
nc -zv <server-ip> 27017           # must fail
nc -zv <server-ip> 80              # must succeed
nc -zv <server-ip> 443             # must succeed

# UFW
sudo ufw status verbose

# SSH hardening config active
sudo sshd -T | grep -E "port|permitroot|passwordauth|allowusers|ciphers|macs|kexalgorithms"

# fail2ban
sudo fail2ban-client status sshd

# Kernel params
sudo sysctl net.ipv4.tcp_syncookies net.ipv4.conf.all.accept_redirects kernel.randomize_va_space

# AppArmor
sudo apparmor_status | head -5

# auditd
sudo systemctl is-active auditd

# Unattended upgrades
sudo unattended-upgrade --dry-run 2>&1 | tail -5

# Docker services
sudo docker service ls

# Confirm dashboard port is NOT on 0.0.0.0
sudo ss -tlnp | grep 3000   # should show 127.0.0.1 or nothing — never 0.0.0.0

# Tunnel connectivity
curl -sf https://<dashboard-subdomain>.<your-domain>/health || echo "tunnel issue"
```

---

## Common Issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| SSH connection refused after port change | Provider firewall or UFW not updated / sshd not reloaded | Update provider firewall first, then `sudo ufw allow <new-port>/tcp && sudo systemctl reload ssh` |
| Locked out of SSH entirely | Typo in `hardened.conf` before reload | Use provider's web console / emergency recovery console |
| Port 3000 still reachable publicly | Provider firewall not configured | Add deny rule in cloud console — UFW alone doesn't stop Docker-published ports |
| Dashboard unreachable via tunnel | cloudflared service stopped | `sudo docker service ps cloudflared-dashboard` — check exit reason |
| CF Access blocks GitHub Actions | Service token headers missing | Confirm `CF-Access-Client-Id` header is in the curl command |
| Let's Encrypt cert not issued | Port 80 not reachable | Check provider firewall, UFW, and A record |
| `unattended-upgrades` failing | Held-back packages | `sudo apt-get -f install && sudo apt full-upgrade` |
| `installArchives() failed` in upgrade log | dpkg lock / broken package state | `sudo dpkg --configure -a && sudo apt-get -f install` |
| Docker images filling disk | Build cache accumulation | `sudo docker builder prune -af` |
| New IP needs SSH access | UFW restricts to old IP | `sudo ufw allow from <new-ip> to any port <SSH_PORT> proto tcp` |
| Tunnel connected but app returns 502 | Traefik dynamic config wrong container name | `sudo docker service ls` to find actual container name, update yml |
| Docker upgrade kills all Swarm services | containerd restart drops containers | `sudo systemctl restart docker` then wait ~30s for Swarm to reschedule |
| Package half-configured (`iH` in `dpkg -l`) | Failed preinst script from broken/missing config | `sudo dpkg --remove --force-remove-reinstreq <pkg>` then `sudo apt-get -f install` |

---

## Reference Links

### PaaS Platforms
- [Dokploy](https://dokploy.com/) — self-hosted PaaS on Docker Swarm
- [Dokploy CLI](https://github.com/Dokploy/cli) — trigger deploys from CI
- [Coolify](https://coolify.io/) — open-source Heroku/Netlify alternative
- [Coolify CLI](https://github.com/coollabsio/coolify-cli) — Coolify command-line tool

### Cloud Provider CLIs
- [AWS CLI](https://aws.amazon.com/cli/) — manage Lightsail instances, firewall rules, DNS
- [doctl (DigitalOcean CLI)](https://docs.digitalocean.com/reference/doctl/) — manage droplets and Cloud Firewalls
- [hcloud (Hetzner CLI)](https://github.com/hetznercloud/cli) — manage Hetzner servers and firewalls
- [OVH CLI](https://labs.ovhcloud.com/en/cli/) — manage OVHcloud resources

### Cloudflare
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) — manage Cloudflare Workers, Tunnel, Access, and DNS from the command line
