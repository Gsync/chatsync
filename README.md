# ChatSync

ChatSync is a self-hosted AI playground for comparing models, managing prompts, and evaluating responses. Send the same prompt to local and cloud models, watch their replies stream side by side, and choose a model to judge the results.

![ChatSync Playground](screenshots/chatsync.gif)

## Features

- **Side-by-side comparisons** — choose a model for each pane, set a shared system prompt, and adjust the temperature or keep each model’s default. The first message locks these choices for the chat.
- **Prompt management** — save reusable prompts in each project and try variations in the Playground.
- **AI evaluation** — select **Evaluate** and choose a judge model to score each model’s responses. The judge receives the entire saved conversation, including replies from local models.
- **Projects and history** — organize chats and prompts by project. ChatSync saves a turn only when every pane replies. If you stop a turn or a pane fails, that turn stays visible until you reload the chat.

### Prompt management

1. Open **Prompts** in your project and select **New prompt**. Give it a name and save the system prompt, user message, or both.
2. Select **Use in Playground** to load the text into a new chat. Choose your models, review the message, and send it when ready.
3. In **Prompt & settings**, choose **Update prompt** to revise the original or **Save as new prompt** to keep a variation. Review the text in the save dialog before saving.

You can also edit or delete prompts from **Prompts**. Temperature belongs to the chat and isn’t saved with the prompt.

## Quick start with Docker

With Docker Compose installed, clone the repository and generate a secret.

```sh
git clone https://github.com/Gsync/chatsync.git
cd chatsync
cp .env.example .env
openssl rand -base64 32
```

Set `AUTH_SECRET` in `.env` to the generated value. To use the bundled PostgreSQL database, leave `DATABASE_URL` empty or unset. If you plan to use [local models](#supported-ai-providers), set their server URLs before starting ChatSync.

```sh
docker compose --profile local-db up -d
```

The app waits for PostgreSQL and runs migrations automatically. To use an existing PostgreSQL server instead, set `DATABASE_URL` to a connection string reachable from the container and run `docker compose up -d` without the profile.

Open [ChatSync](http://localhost:3738), sign up, and add a provider key in **Settings** if you’re using a cloud model. In the Playground, select a model in each pane and send your first message.

## Supported AI providers

ChatSync discovers models from configured providers. For Ollama and LM Studio, start the model server and set its URL in `.env`. Neither requires an API key.

| Local provider                   | Variable            | ChatSync running locally | ChatSync in Docker, model server on host |
| -------------------------------- | ------------------- | ------------------------ | ---------------------------------------- |
| [Ollama](https://ollama.com)     | `OLLAMA_BASE_URL`   | `http://localhost:11434` | `http://host.docker.internal:11434`      |
| [LM Studio](https://lmstudio.ai) | `LMSTUDIO_BASE_URL` | `http://localhost:1234`  | `http://host.docker.internal:1234`       |

These are example URLs. Inside the app container, `localhost` refers to the container itself. Make sure the model server accepts connections from Docker.

For cloud providers, add a personal API key in **Settings** or set a server-wide key in `.env`. Anyone with an account can use the server-wide key for a provider unless they’ve added their own.

| Cloud provider                            | Environment variable |
| ----------------------------------------- | -------------------- |
| [OpenAI](https://platform.openai.com)     | `OPENAI_API_KEY`     |
| [Google Gemini](https://ai.google.dev)    | `GOOGLE_API_KEY`     |
| [DeepSeek](https://platform.deepseek.com) | `DEEPSEEK_API_KEY`   |
| [OpenRouter](https://openrouter.ai)       | `OPENROUTER_API_KEY` |

## Configuration

Start with [`.env.example`](.env.example) and set the provider variables above as needed.

- **`AUTH_SECRET`** signs sessions and derives the encryption key for stored API keys. Keep it stable and backed up. Changing it makes previously saved keys unreadable.
- **`DATABASE_URL`** points to PostgreSQL. The Docker entrypoint defaults to the bundled database. Local development requires an explicit connection string.
- **`BETTER_AUTH_BASE_URL`** defaults to `http://localhost:3738`. Set it to the public app URL when hosting elsewhere.

## Local development

Use [Node.js](https://nodejs.org) 22.12 or later in the 22.x series, [pnpm](https://pnpm.io) 9+, and PostgreSQL 15+. Follow the [clone and secret setup](#quick-start-with-docker) above and skip the Docker commands. Create a PostgreSQL database and set `DATABASE_URL` in `.env` to its connection string.

```sh
pnpm install
pnpm db:migrate
pnpm dev
```

Open [ChatSync](http://localhost:3738).

### Development commands

```sh
pnpm dev              # Start dev server
pnpm build            # Production build
pnpm preview          # Preview production build
pnpm test             # Run unit tests
pnpm lint             # Check formatting and linting
pnpm format           # Auto-fix formatting
pnpm check            # Type checking
```

### Database

```sh
pnpm db:generate      # Generate migration files
pnpm db:migrate       # Run migrations
pnpm db:push          # Push schema directly (dev)
pnpm db:studio        # Open Drizzle Studio
```

## Tech Stack

- **Framework:** SvelteKit + Svelte 5
- **AI SDK:** Vercel AI SDK v6
- **Database:** PostgreSQL + Drizzle ORM
- **Auth:** better-auth
- **Styling:** Tailwind CSS v4
- **Testing:** Vitest + Playwright

## License

[MIT](LICENSE)
