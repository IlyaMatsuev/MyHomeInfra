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

On the first run, it prints the server's GitHub SSH key and waits until you add it at https://github.com/settings/ssh/new, then clones the projects into `~/projects`.

## 🎫 License

[PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other noncommercial use. Contact me for commercial use.
