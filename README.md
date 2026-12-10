# My Home Infra (homelab setup)

The repository containing the infrastructure for the MyHome projects ecosystem.

The project uses [Ansible](https://docs.ansible.com/) for automating MyHome infra.

This configuration was done with an assumption that you run [Debian](https://www.debian.org/CD/http-ftp/) as the OS for the homelab server.

## 🛠️ Setup (client machine)

The entire configuration process of your homelab server will be run from another machine in the same local network. You will need to install the Ansible CLI:

```shell
# For macOS
brew install ansible
```

Install "yq" for reading yaml files from the scripts:

```shell
# For macOS
brew install yq
```

Copy the config file and fill in your details (ssh, dns, git, projects):

```shell
npm run setup
# Then fill in your values in group_vars/homelab/config.yaml
```

Configure SSH connection to the home server:

```shell
npm run ssh:setup:client

# Verify the connection works
npm run ssh:verify <alias>
```

Start the home server setup:

```shell
npm run migrate
```

On the first run, it prints the server's GitHub SSH key and waits until you add it at https://github.com/settings/ssh/new, then clones the projects into `~/projects` and installs them (see below).

## 📦 Projects

There are many different projects in my MyHome ecosystem. In order to configure the installation/uninstallation/setup lifecycle of each of the projects, each of them must have the `myhome.yaml` manifest file. Projects without it are skipped, and the setup prints which ones.

`myhome.yaml` defines how the project should be installed, uninstalled or what other scripts/actions are available for it.
This is the `myhome.yaml` file structure (in the project's root):

```yaml
# myhome.yaml in the project's root
scripts:
  install: bash scripts/install.sh
  uninstall: bash scripts/uninstall.sh
  # Optional: run as root right after the matching script above
  install_root: bash scripts/install_root.sh
  uninstall_root: bash scripts/uninstall_root.sh
```

- The commands run from the project's folder. `_root` scripts are run with sudo
- The project's `env` values from the config are passed to the scripts as env variables
- If an `install` command fails, the project's `uninstall` commands are run to roll it back, then the setup stops
- The commands must not ask for input, must exit with an error when they fail and must be safe to run again

With this, you can adjust your homelab infra based only on the projects that you actually need.

## 🎫 License

[PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other noncommercial use. Contact me for commercial use.
