# ShareLocal qualification

Run `make sharelocal` in DeployLab after installing its dependencies. Requires Go 1.23+, Git, tar and network access to fetch the public ShareLocal repository. Reads reports/index.html and writes reports/sharelocal.json. An unavailable tool or failed execution stops the command.

The runner extracts two pinned commits into fresh temporary directories and builds a small caller of their real Go client and relay. A local TLS server terminates HTTPS and an HTTP origin serves DeployLab's HTML. Every run verifies the file digest, closes the origin socket, expects 502, restarts the origin on the same address, and checks the digest through the original link. All three checks are critical and use DeployLab's acceptance function. The last run rechecks the old version with a new session. It does not establish in-place rollback or session migration. No public tunnel or Cloudflare service is involved.
