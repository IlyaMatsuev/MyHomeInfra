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

Install the packages of the menu (needs Node.js 22.22.2+, 24.15+ or 26+):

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

- `Install homelab` sets up the server, then installs the services you pick
- `Services` lists the projects from the config. Each can be installed (also to update and reinstall it), uninstalled, or have its settings changed. The apps it depends on are managed the same way in `Manage dependencies`
- `Uninstall homelab` uninstalls all services, then offers to delete their folders with all the data. Docker and the server's settings stay
- `Install` downloads the latest version first. It stops if that conflicts with changes made on the server. It asks only for the required settings that are missing
- `Uninstall` runs the project's `uninstall` scripts. The project's folder stays on the server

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
- `menu` describes the project's settings and dependencies for the menu
- The commands (except `after_` ones) must not ask for input, must exit with an error when they fail and must be safe to run again

With this, you can adjust your homelab infra based only on the projects that you actually need.

## 🧑‍💻 Development

The menu is written in TypeScript. `npm run menu` builds it into `dist/` and starts it.

- `src/menus` - what each menu shows
- `src/services` - installing and uninstalling services, dependencies and the homelab
- `src/settings` - reading, asking for and saving the projects' settings
- `src/manifest` - reading `myhome.yaml`
- `src/server` - running commands, scripts and playbooks on the server
- `src/config` - reading `config.yaml`

```shell
npm run build
npm test
npm run typecheck
npm run eslint ./
npm run prettier ./
```

## 🎫 License

[PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other noncommercial use. Contact me for commercial use.
