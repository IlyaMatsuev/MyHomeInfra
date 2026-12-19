# MyHome menu: design

## Intent

A terminal menu on the client machine to manage the homelab: install or uninstall everything, or open one service, change its settings and reinstall it or one of its dependencies. Nobody has to open config files on the server and fill them in by hand, and the menu knows what to ask.

It is built in phases, each useful by itself.

## Goals

- Move between menus: homelab -> services -> one service -> one dependency
- Installing a service asks only for the required values that are missing
- The env variables and secrets of a service and its dependencies can be seen and changed from the menu
- One dependency (e.g. Radarr) can be reinstalled without touching the others
- Projects describe themselves in `myhome.yaml`. A new project needs no change in the menu's code

## Non-goals

- A web UI, or a menu running on the server
- Automating steps in other apps' UIs: the menu tells the user what to do and waits
- Changing `npm run infra:install` and `npm run migrate`: they keep working without the menu, and install the dependencies too
- Interactive `install`/`uninstall` scripts: Ansible runs them without a terminal. Only the `after_` scripts can ask for input

## Must never happen

- Data or settings deleted without an explicit, separate confirmation
- Secrets in command arguments, logs, Ansible output or git
- An existing value overwritten without the user changing it

## Approaches

- **A. Menu on the client, Ansible does the work (picked).** Ansible tasks have no terminal, so the menu asks its questions between Ansible runs. Reuses the existing roles, restore and rollback. Costs: a few seconds of startup per action, no live output of long steps, works only from a machine with this repo.
- **B. A `myhome` command on the server.** Fast, live output, works from any SSH client. But a fresh server has no menu yet, so installing and migrating stay on the client: two tools, and most of the `projects` role rewritten.
- Dropped: questions as Ansible prompts (text only, no menus), and one form before the install (can't cover values that exist only after an app has started).

## Menus

The main menu is a first version and is expected to change, so menus are kept as simple lists that are easy to edit.

```text
MyHome               Services              Media Manager           Dependencies      Radarr
> Install homelab    > Hub                 > Manage dependencies   > Radarr          > Configs
  Services             Media Manager         Settings                Sonarr            Install
  Uninstall homelab    ...                   Install                 ...               Uninstall
  Exit                 Back to Menu          Uninstall               Back              Back
                                             Back
```

- Services come from `projects.repos` in `config.yaml`
- A service without `menu` in its manifest shows only Install and Uninstall. Without a manifest, it's listed as not installable
- Before a service is cloned its manifest is unknown, so only Install is shown
- After an action the result is shown, then the same menu again. Ctrl+C during a question cancels the action and goes back

## `menu` in `myhome.yaml`

Optional. `state` and `scripts` don't change, except for the new `after_` scripts.

```yaml
menu:
    title: Media Manager # the folder name by default
    # Variables in the project's .env
    settings:
        - label: OpenAI API key
          env: OPENAI_API_KEY
          required: true # false by default
          secret: true # false by default
        - label: Radarr API key
          env: RADARR_API_KEY # not required: it doesn't exist before Radarr runs, after_install sets it
          secret: true
        - label: Cache lifetime (seconds)
          env: CACHE_TTL
    dependencies:
        - name: radarr
          title: Radarr
          configs:
              - file: configs/radarr/.env.radarr
                example: configs/radarr/.env.radarr.example
                # Optional lists of variable names: required: [...], secret: [...]
          scripts:
              install: bash scripts/service.sh install radarr
              uninstall: bash scripts/service.sh uninstall radarr
              # Runs after "install" in a real terminal, so it can ask for input
              after_install: bash scripts/service.sh after_install radarr
```

### Settings (service)

- Always the `.env` in the project's root, created from `.env.example` when missing
- Only the listed variables are shown in the menu. Others keep their value from the example
- The comment above a variable in `.env.example` is shown as its description

### Configs (dependency)

- Files with the dependency's own variables. All of them are shown, with names, defaults and descriptions read from `example`
- A file without `required` is never asked about: it's created from the example, and changed only through the dependency's menu

### Required values

- Only required values are asked during an install, and only when they're missing (absent or empty). Optional ones are never asked
- Examples have to leave required variables empty, otherwise a placeholder looks like an answer

### `after_` scripts

- `after_install` and `after_uninstall` run after the script with that name and its `_root` one succeeded. They work in a dependency's `scripts` and in the service's own
- They are for what the user has to do by hand, e.g. finish Radarr's setup and paste its API key. The script prints what to do, waits, and saves the values to the project's `.env` itself
- The menu runs them directly over `ssh -t`, not through Ansible, so they have a terminal. They run as the user, from the project's root, with nvm loaded, and read their values from `.env`
- They have to be safe to run again: ask only for what's missing
- A failed or cancelled one doesn't roll anything back. The menu shows the error and stops, and the next Install runs it again
- Only the menu runs them. `npm run infra:install` and `npm run migrate` ignore them, so they still run unattended

Dependencies are installed in the listed order. Their `scripts` support the same names and rules as the service's own.

## Flows

### Install a service (also reinstall)

1. Ansible clones the project, or pulls the latest version. It stops if that conflicts with local changes or commits (`git pull --ff-only`, since the Ansible git module drops unpushed commits)
2. The menu reads the manifest, settings and configs over SSH, and creates missing files from their examples
3. It asks for missing required values. Values in the project's `env` in `config.yaml` are used without asking
4. It saves the answers on the server
5. For each dependency: Ansible installs it, then the menu runs its `after_install`
6. Ansible runs the service's own `install` scripts, with the same rollback as today, then the menu runs its `after_install`

If it fails or is cancelled, the answers stay saved, so the next Install continues from what's missing.

### Dependency

Install does steps 2-5 for that dependency only. A failure rolls back only that dependency.

### Settings and Configs

Lists the variables with their values, secrets as `****`. Picking one shows its description and lets the user change it. When leaving with changes, the menu offers to reinstall, since running containers don't pick them up.

### Install homelab

After a confirmation, Ansible runs the server roles (`base`, `ssh`, `github`), then the user ticks services (all by default) and each goes through "Install a service". If one fails, the menu asks whether to continue with the rest.

### Uninstall

- A service or dependency: asks to confirm, then runs its `uninstall` scripts, then `after_uninstall`. A service's dependencies are uninstalled after it, in reverse order. Data, settings and the clone stay
- Homelab: does that for every service, in reverse order, then separately offers to delete project folders with their data: the user picks them (none by default) and types in the SSH alias. Nothing is deleted if an uninstall failed. Docker, SSH settings, Docker volumes and anything outside the project folders (e.g. the media drive) are never removed

## How it's built

- `npm run menu`, a TypeScript project in `src/`, built to `dist/`, with `@inquirer/prompts` for the menus and `yaml` for the files. Node is already needed for the npm scripts
- A new playbook, `service.yaml`, runs one action (`clone`, `install`, `uninstall`) for one service or dependency, passed as variables. It reuses `install_project.yaml` so there's one install and rollback implementation
- The settings and config files on the server are the only copy of the values. The menu reads them over SSH and writes them back through stdin. The content is received in full first, then written into the existing file, so its owner, permissions and Docker mounts stay. New files are readable only by the user. Only the changed variable is touched: comments, order and multi-line values stay
- Files are found by the paths in the manifest, which can't leave the project's folder
- The sudo password is asked once per menu session, kept in memory and handed to Ansible without being written to disk

## Phases

1. **Menus and services:** all menus except dependencies and settings, install/uninstall per service, install homelab, the `service.yaml` playbook. Needs only `scripts`
2. **Settings:** the `menu.settings` section, questions during install, the Settings menu. First project: Minecraft, since it has one `.env`
3. **Dependencies:** `menu.dependencies` and their configs, with Media Manager first, the only project with many
4. **Manual steps:** the `after_` scripts, for the API keys the Media Manager needs
5. **Uninstall homelab**, including the separate data deletion

Phases 2-4 also need changes in the projects' repos (manifests, scripts, empty required values in the examples). Those belong to the existing issues of the projects.

## Checks

- Unit tests (`node --test`) for changing a variable in a settings file and for reading manifests
- Every flow runs against fake projects in a scratch folder, never a real server

## Left to the builder

Wording, colors, file layout inside `src/`, and how errors are displayed, as long as the failed command's error is visible.
