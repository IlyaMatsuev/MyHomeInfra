# Configure SSH connection

This manual describes how to configure an SSH connection between machines over the local network (or via the Internet).

## Quick setup

Run these commands in this order, since the second one disables password login:

1. On your client (generates the key, copies it to the server, adds `<alias>` and, if `dns.domain` is set, `<alias>-pub` hosts to `~/.ssh/config`):

```shell
# SSH details come from the secrets, update it in after copying
cp group_vars/homelab/secrets.yaml.example group_vars/homelab/secrets.yaml

# Add SSH config
npm run ssh:setup:client
```

> If you want to use the SSH connection over the Internet, consider setting a custom `ssh.public_port` like `2222` instead of `22` for a better disguise.

2. Set up the server with Ansible, which connects through `ssh.alias` (the `ansible_host` in [inventory.yaml](../../inventory.yaml)).
The `base` role installs `fail2ban`, the `ssh` role disables password and root login and allows only the user Ansible connects as:

```shell
npm run migrate
# Or only the SSH settings, once "base" has run
npm run migrate -- --tags ssh
```

3. **[Optional]** Configure port forwarding (for access over the Internet via `<alias>-pub`)

In the router settings, configure port forwarding:

- External port: `ssh.public_port` from the secrets
- Internal port: `22` (default)
- Internal address: `ssh.server_ip` from the secrets

4. On your client, check the connection:

```shell
# npm run ssh:verify <alias>
npm run ssh:verify home
npm run ssh:verify home-pub
```

Keep your current SSH session to the server open until `npm run ssh:verify home` passes.

---

## Troubleshooting

To verify logs from the SSH server:

```shell
sudo journalctl -u ssh -n 50 --no-pager
```

To verify logs from the SSH client:

```shell
# "home" is a host configured in "~/.ssh/config"
ssh -v home
```

If everything is correct, but you still cannot log in (`Permission denied (publickey)`):

1. Check the permissions of the `~/.ssh` folder on the server, they have to be like this:

```shell
ls -ld ~/.ssh
# Good: drwx------
# Bad: drwxrwxr-x
```

2. The public key from the client must be in the `~/.ssh/authorized_keys` on the server

To manage `fail2ban` on the server:

- Check status and banned IP addresses: `sudo fail2ban-client status sshd`
- Check logs: `sudo tail -f /var/log/fail2ban.log`
- Unban an IP address: `sudo fail2ban-client set sshd unbanip <IP>`
- Change the rate limits in [roles/ssh/tasks/main.yaml](../../roles/ssh/tasks/main.yaml) and run `npm run migrate -- --tags ssh`: the next run overwrites edits made on the server
