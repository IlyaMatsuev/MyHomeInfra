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

Install the dependencies:

```shell
npm install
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
npm run infra:install
```

On the first run, it prints the server's GitHub SSH key and waits until you add it at https://github.com/settings/ssh/new, then clones the projects into `~/projects` and installs them (see below).

### Menu

To install the homelab or manage its services from an interactive menu, run:

```shell
npm run menu
```

### Migration

When migrating from another server, use:

```shell
npm run migrate <old server: SSH alias or user@host>
# Dry run
npm run migrate:check <old server>
```

On top of the installation, it will also copy the data, settings and configs (`state` in the projects' `myhome.yaml`) from the old server.

- A project is found on the old server by its repository folder name. If the same project on the old server has different name, its `state` will not be migrated
- Only the files outside git are migrated (other files will be copied during git clone)
- The old server needs the same sudo password, since the setup asks for it once

## 📦 Projects

There are many different projects in my MyHome ecosystem. In order to configure the installation/uninstallation/setup lifecycle of each of the projects, each of them must have the `myhome.yaml` manifest file. Projects without it are skipped, and the setup prints which ones.

`myhome.yaml` defines how the project should be installed, uninstalled or what other scripts/actions are available for it.
Check its structure in [this example](myhome.example.yaml).

- The commands run from the project's folder. `_root` scripts are run with sudo
- The project's `env` values from the config are passed to the scripts as env variables
- If an `install` command fails, the project's `uninstall` commands are run to roll it back, then the setup stops
- What's installed is saved in the project's `.git/config` on the server, so the menu only uninstalls what is installed. Projects downloaded before this was added count as installed until their next install or uninstall
- `title`, `settings` and `dependencies` describe the project, its settings and the apps it needs
- The commands (except `after_` ones) must not ask for input, must exit with an error when they fail and must be safe to run again

With this, you can adjust your homelab infra based only on the projects that you actually need.

## 🧑‍💻 Development

The menu is written in TypeScript. `npm run menu` builds it into `dist/` and starts it.

```shell
npm run build
npm test
npm run typecheck
npm run eslint ./
npm run prettier ./
```

The end-to-end tests run the playbooks and the menu against a throwaway Debian VM. It requires [Lima](https://lima-vm.io/):

```shell
brew install lima

npm run test:e2e
# Keep the VM and reuse it next time, e.g. to run a single spec
KEEP_VM=1 npm run test:e2e menu

# Try the menu on the VM, which is created when there is none. It asks for the VM's sudo password
npm run vm:menu
npm run vm:password
# Stop the VM to free its memory, start it again (or create it), or delete it
npm run vm:stop
npm run vm:start
npm run vm:kill
```

## 🎫 License

[PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other noncommercial use. Contact me for commercial use.
