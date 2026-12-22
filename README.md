*This project has been created as part of the 42 curriculum by Lcournoy, Wailas, Edrouet, Storck, Mabaran.*

# ft_transcendence

## Description

**Pokipo** is a web-based multiplayer gaming project developed as our final common project at 42.

The project combines an interactive game with a complete web application, allowing players to create accounts, customize their profiles, compete against each other and interact through various social features.

At its core, the application offers a real-time multiplayer experience, supported by a dedicated backend API, a relational database and a monitoring infrastructure.

### Main Features

- User registration, authentication and profile management.
- A playable web-based game with real-time multiplayer support.
- Online lobbies and remote player interactions.
- A semi-procedural map generation system.
- Friend management, online status and private messaging.
- Player statistics, match history and leaderboards.
- An achievement and progression system.
- An in-game shop and cosmetic inventory.
- Application monitoring and centralized log management.

## Instructions

The whole project lifecycle (build, launch, monitoring, shutdown) is handled by the `Makefile`.

### Prerequisites

The project is designed to run on a Linux machine (tested on Debian 13). The following tools are required:

| Tool | Purpose |
|---|---|
| **Git** | Cloning the repository |
| **Make** | Running the project lifecycle (`Makefile`) |
| **OpenSSL** | Generating the local TLS certificates (nginx, Grafana, Prometheus) |
| **Docker Engine** | Running the containers |
| **Docker Compose v2 plugin** | `docker compose` command (not the legacy `docker-compose`) |

Recommended resources: **at least 4 CPU cores and 6 GB of RAM** (the full stack, including monitoring, is heavy on low-spec virtual machines).

**Installing the dependencies (Debian / Ubuntu):**

```bash
sudo apt update
sudo apt install -y git make openssl curl
curl -fsSL https://get.docker.com | sudo sh
```

**Running Docker without `sudo`:**

```bash
sudo usermod -aG docker $USER
newgrp docker
```

Check the installation:

```bash
docker --version
docker compose version
```

### Installation

Clone the repository:

```bash
git clone https://github.com/Lazl00/ft_transcendence.git
cd ft_transcendence
```

### Environment Configuration

Create your local environment file:

```bash
cp .env.example .env
```

Configure the required environment variables:

```dotenv
DB_NAME=app_db
DB_USER=admin
DB_PASSWORD=your_secure_password

GRAFANA_ADMIN_USER=admin
GRAFANA_PASSWORD_USER=your_secure_grafana_password
```

Make sure to use secure credentials for your local environment.

**Never commit your `.env` file, private keys or sensitive credentials to the repository.**

### Running the Project

Everything is handled by `make`. The `.env` file must exist first (see [Environment Configuration](#environment-configuration)), otherwise the build stops with an error.

| Command | Description |
|---|---|
| `make` / `make up` | Generates the TLS certificates if missing, then starts the stack in the background. |
| `make build` | Builds the Docker images without starting the containers. |
| `make down` | Stops and removes the containers. Data is kept. |
| `make re` | Removes the containers and local images, then rebuilds and restarts everything. |
| `make logs` | Follows the logs of all services. |
| `make clean` | Removes the containers and locally built images. Data is kept. |
| `make fclean` | Same as `clean`, and **also deletes the volumes (database included)**. |
| `make certs` | Generates the self-signed certificates (nginx, Grafana, Prometheus) if missing. |

**Monitoring-only commands** (they use the `monitoring` Docker Compose profile):

| Command | Description |
|---|---|
| `make mon` / `make mon-up` | Starts the monitoring services. |
| `make mon-down` | Stops them. |
| `make mon-re` | Stops, cleans (volumes included) and restarts them. |
| `make mon-logs` | Follows the monitoring logs. |
| `make mon-clean` | Removes the monitoring containers, volumes and local images. |

The application is exposed through an NGINX reverse proxy and is available at:

```text
https://localhost:8080
```

A browser security warning may appear when using locally generated certificates.

## Resources

### Documentation

The following documentation was used as a technical reference throughout development:

- [React Documentation](https://react.dev/)
- [Fastify Documentation](https://fastify.dev/)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [Docker Documentation](https://docs.docker.com/)
- [Phaser Documentation](https://docs.phaser.io/)
- [Prometheus Documentation](https://prometheus.io/docs/)
- [Grafana Documentation](https://grafana.com/docs/)
- [Loki Documentation](https://grafana.com/docs/loki/latest/)

### AI Usage

AI tools were used as development assistance for a limited number of tasks, mainly:

- Technical research and documentation.
- Debugging assistance.
- Exploring possible implementation approaches.
- Improving technical explanations and project documentation.

AI-generated suggestions were reviewed and evaluated before being used. Keeping AI usage to a minimum was important to us, especially for our final common project at 42. We wanted to understand and take ownership of the code we were writing rather than rely on generated solutions.

## Team Information

| Member | Role |
|---|---|
| Laslo (Lcournoy) | Product Owner, Developer |
| Esteban (Edrouet) | Project Manager, Developer |
| Sidney (Storck) | Software Architect, Developer |
| Walid (Wailas) | Developer |
| Malko (Mabaran) | Developer |

### Roles and Responsibilities

- **Product Owner:** Defines the product vision, priorities and expected features.
- **Project Manager:** Coordinates the team's work and keeps track of project progress.
- **Software Architect:** Contributes to the application's architecture and overall technical consistency.
- **Developers:** Implement and integrate the project's features.

## Project Management

We mainly used the following tools to coordinate our work:

- **Git / GitHub:** Source control, collaboration and code integration.
- **Discord:** Team communication, discussions and day-to-day coordination.

### Workflow

We established a clear Git workflow from the beginning, which made collaboration and code integration much easier throughout the project.

We mainly worked with two branches: `main` and `develop`.

The `main` branch acted as a stable version of the project, reserved for major updates that had already been integrated and tested.

The `develop` branch was our main working branch. Whenever we started working on a new feature, we created a dedicated branch from it, following this naming convention:

- Created a feature branch using the `feature/NameOfTheFeature` format.
- Worked on the feature independently until it was ready to be integrated.
- Opened a pull request targeting `develop` after checking the implementation with the team.

Once major updates had been integrated and tested, such as the multiplayer implementation or improvements to the live chat, we merged `develop` into `main`. Development then continued on `develop`.

This workflow helped us keep the main branch stable while allowing everyone to work on different features simultaneously.

### Project Planning

We wanted to finish the project before December 23rd so we could actually enjoy our winter break. That gave us a clear deadline and a good reason to stay focused.

Our Project Manager helped organize everyone's workload and establish short, mid and long-term goals. This allowed us to keep track of our progress while working on different parts of the project in parallel.

Thanks to this organization and our relatively straightforward workflow, we managed to avoid major integration issues and keep development moving forward.

## Technical Stack

### Frontend

- React
- TypeScript
- Vite
- Phaser 4
- Tailwind CSS

### Backend

- Node.js
- TypeScript
- Fastify 5
- PostgreSQL client libraries
- Fastify WebSocket
- Argon2
- Prometheus client

### Database

- PostgreSQL 16

### Infrastructure and DevOps

- Docker
- Docker Compose
- NGINX
- Prometheus
- Grafana
- Loki
- Promtail
- PostgreSQL Exporter
- NGINX Prometheus Exporter

### Communication

- HTTP REST API
- WebSockets

### Security

- Argon2id password hashing.
- Hashed session tokens.
- HTTP-only authentication cookies.
- HTTPS reverse proxy.
- API rate limiting.

## Architecture

The application is organized into three main parts:

1. **Frontend:** Handles the user interface, game rendering, navigation and user interactions.
2. **Backend:** Handles authentication, application logic, database operations, social features and game-related services.
3. **Infrastructure:** Provides database persistence, reverse proxying, monitoring and centralized logging.

The frontend communicates with the backend through HTTP endpoints and WebSocket connections.

NGINX acts as the HTTPS entry point and reverse proxy for the application.

The backend communicates with PostgreSQL to store and retrieve persistent application data.

### Monitoring Architecture

The monitoring infrastructure uses two complementary systems:

- **Prometheus:** Collects application and infrastructure metrics.
- **Grafana:** Provides dashboards and data visualization.
- **Loki:** Stores and indexes application logs.
- **Promtail:** Collects and forwards logs to Loki.

Together, these tools provide centralized monitoring and log management without relying on the ELK stack.

## Database Schema

The project uses PostgreSQL as its relational database.

The schema is designed to manage player accounts, authentication, social interactions, progression, shop ownership and match history.

### Tables

| Table | Description |
|---|---|
| `players` | Player profiles, progression, statistics and currency. |
| `player_credentials` | Password hashes and credential information. |
| `sessions` | Authenticated player sessions. |
| `friendlist` | Friend requests and accepted friendships. |
| `chat_messages` | Private messages exchanged between players. |
| `shop_items` | Available cosmetic shop items. |
| `players_items` | Items owned by each player. |
| `achievements` | Available achievements and unlock conditions. |
| `players_achievements` | Achievements unlocked by players. |
| `match_history` | Match information and lifecycle status. |
| `player_history` | Player participation and results for each match. |

### Relationships

- A player has one credential record.
- A player can have multiple active or historical sessions.
- Players can establish friendships with other players.
- Players can exchange private messages.
- Players can own multiple shop items, and shop items can belong to multiple players.
- Players can unlock multiple achievements.
- Matches can contain multiple participating players.
- Player match results are stored separately from general match information.

### Data Integrity and Security

The database uses:

- Primary keys and foreign keys.
- Unique constraints to prevent duplicate accounts and items.
- Check constraints to validate values and statuses.
- Cascading deletion where appropriate.
- Indexes to improve lookup and relationship queries.
- Argon2id for password hashing.
- Hashed session tokens rather than storing raw session tokens.

The equipped skin relationship also ensures that a player can only equip an item they actually own.

### Entity Relationship Diagram

```mermaid
erDiagram
    players ||--|| player_credentials : has
    players ||--o{ sessions : owns
    players ||--o{ friendlist : participates
    players ||--o{ chat_messages : sends
    players ||--o{ chat_messages : receives
    players ||--o{ players_items : owns
    shop_items ||--o{ players_items : acquired
    players ||--o{ players_achievements : unlocks
    achievements ||--o{ players_achievements : awarded
    match_history ||--o{ player_history : contains
    players ||--o{ player_history : participates

    players {
        int id PK
        varchar username
        text email
        int level
        int xp
        int money
        int wins
        int losses
        text avatar_path
    }

    player_credentials {
        int player_id PK, FK
        text password_hash
    }

    sessions {
        char token_hash PK
        int player_id FK
        timestamp expires_at
    }

    friendlist {
        int player1 PK, FK
        int player2 PK, FK
        varchar invite_status
    }

    chat_messages {
        bigint id PK
        int sender_id FK
        int recipient_id FK
        varchar body
        timestamp sent_at
    }

    shop_items {
        int id PK
        varchar name
        varchar type
        int price
        text asset_path
    }

    players_items {
        int player_id PK, FK
        int item_id PK, FK
    }

    achievements {
        int id PK
        varchar name
        varchar stat
        int threshold
    }

    players_achievements {
        int player_id PK, FK
        int achievement_id PK, FK
    }

    match_history {
        int id PK
        varchar gamemode
        varchar status
        timestamp started_at
        timestamp finished_at
    }

    player_history {
        int player_id PK, FK
        int match_id PK, FK
        boolean is_winner
        int finish_time_ms
    }
```

## Features List

| Feature | Description | Main Contributor |
|---|---|---|
| Gameplay | Core game mechanics and player experience. | Lcournoy |
| Art Direction | Visual identity and artistic direction. | Storck |
| Digital Art | Creation of visual game assets. | Lcournoy |
| Frontend | Application interfaces and navigation. | Storck |
| Pixel Art | Pixel art assets and visual elements. | Storck |
| Backend | API endpoints and application services. | Edrouet |
| Database | PostgreSQL schema and data management. | Edrouet |
| DevOps | Containerization and infrastructure. | Wailas |
| Monitoring | Metrics, dashboards and log aggregation. | Wailas |
| Map Generation | Semi-procedural map generation system. | Mabaran |
| Social Features | Friends, messaging and online interactions. | Storck |
| Multiplayer | Real-time remote player interactions. | Lcournoy |
| Progression | Statistics, achievements and player progression. | Edrouet |

## Modules

The following table describes the modules selected for the project, their implementation and the reasoning behind each choice.

**Point values:** Major modules = 2 points, Minor modules = 1 point.

### IV.1 — Web

| Module | Type | Points | Implementation |
|---|---|---:|---|
| Framework for both frontend and backend | Major | 2 | React and Fastify are used for the frontend and backend. |
| Real-time features using WebSockets | Major | 2 | WebSocket connections support real-time multiplayer interactions. |
| User interactions | Major | 2 | User profiles, friends and chat functionalities. |

**Justification:**

The project uses a modern web application architecture, with a dedicated frontend and backend. WebSockets enable real-time communication, which is essential for multiplayer gameplay and social interactions.

### IV.3 — User Management

| Module | Type | Points | Implementation |
|---|---|---:|---|
| Standard user management and authentication | Major | 2 | Account registration, login, sessions and profile management. |
| Game statistics and match history | Minor | 1 | Player statistics and persistent match records. |

**Justification:**

Players can create accounts, authenticate securely and manage their profiles. The application also stores player statistics and match history, allowing users to keep track of their progression.

### IV.6 — Gaming and User Experience

| Module | Type | Points | Implementation |
|---|---|---:|---|
| Complete web-based game | Major | 2 | Browser-based game implemented with Phaser. |
| Remote players | Major | 2 | Online multiplayer communication through WebSockets. |
| Multiplayer with more than two players | Major | 2 | Multiplayer sessions support up to three simultaneous players. |
| Gamification | Minor | 1 | Achievements, player progression, statistics and rewards. |

**Justification:**

The game is playable directly in the browser and supports remote multiplayer sessions. The progression system adds long-term objectives and rewards, giving players more reasons to keep playing.

### IV.7 — DevOps

| Module | Type | Points | Implementation |
|---|---|---:|---|
| Monitoring with Prometheus and Grafana | Major | 2 | Metrics collection and monitoring dashboards. |
| Health checks, status page and backup/recovery tooling | Minor | 1 | Database health checks, NGINX status endpoint and database backup/restore scripts. |

**Justification:**

The infrastructure includes monitoring tools to keep track of application and service health. Database backup and restoration scripts are also provided.

### IV.10 — Modules of Choice

| Module | Type | Points | Implementation |
|---|---|---:|---|
| Semi-procedural map generation | Minor | 1 | Custom map generation using chunks, randomness and tile-related logic. |
| Loki and Promtial's setup | Minor | 1 | Complete monitoring, and API requests monitoring |

**Justification:**

The project includes a complex randomized map generation system designed to introduce variation between game environments while preserving coherent level structures and gameplay constraints.

We thought having a complete monitoring was important, to make our API commands and server requests debugging easier.


### Points Summary

| Category | Points |
|---|---:|
| Web | 6 |
| User Management | 3 |
| Gaming and User Experience | 7 |
| DevOps | 3 |
| Modules of Choice | 1 |
| **Total** | **20** |

*This is a provisional total based on the implemented features listed above. Final module validation remains subject to project evaluation.*

## Individual Contributions

### Laslo (Lcournoy) — Gameplay, Art Direction & Digital Art

- Gameplay development and mechanics.
- Digital art and visual asset creation.
- Gameplay polish and improvements to the overall player experience.

**Challenges and solutions:**

- Getting the movement to feel right took quite a bit of tweaking. I experimented with different values for each movement mechanic and kept adjusting them throughout the project until the game felt good to play.
- Communication with the backend through the API went smoothly, thanks to the solid work done on the backend side.
- The collision system was a more technical challenge, especially with the freedom of movement, one-way platforms and changing player hitboxes (a feature that was eventually removed from the final version). I learned a lot about movement vectors during this process and ended up finding a simpler approach using Phaser's built-in collision system.

### Walid (Wailas) — DevOps & Monitoring

- Implementation of the monitoring infrastructure.
- DevOps configuration and containerized infrastructure.
- Prometheus metrics collection.
- Grafana dashboards.
- Centralized logging with Loki and Promtail.

**Challenges and solutions:**

- I had never done any DevOps or monitoring before this project, so setting up the whole containerized infrastructure with Docker Compose, Prometheus, Grafana, Loki, and Promtail was completely new to me.
- Getting all the services to communicate securely inside an internal network behind Nginx (with HTTPS, reverse proxy routing, and Prometheus sub-path prefixing) took quite a bit of debugging, especially to fix 404/502 errors and make sure `nginx-exporter` could properly scrape `/stub_status`.
- Automating Grafana provisioning (datasources with a fixed UID and dashboards) so that everything works cleanly out of the box without "No data" or "Datasource not found" errors on a fresh volume was another big challenge, which I solved through careful volume mounting and configuration testing.

### Esteban (Edrouet) — Database & Backend

- PostgreSQL database design and implementation.
- Backend development and application services.
- Database relationships, constraints and persistence.
- Backend API development and integration.

**Challenges and solutions:**

- I had previously never done any back-end parts in any project, so this was a new experience for me.
- I had to familiarize with SQL, Queries, re learn a bit more about REST API but also try to understand TypeScript's new syntax
- The biggest challenge that I had was to create tables that made sense and doesn't end up in spaghetti relashionships

### Sidney (Storck) — Frontend & Visual Integration

- Frontend application development.
- Definition and application of the game's artistic direction.
- Pixel art and visual assets.
- Application of the visual identity across the application menus.
- Integration of frontend interfaces with backend services.
- Collaboration with the backend team to connect application features.

**Challenges and solutions:**

- The First challenge was to learn TypeScript on the project and how it can be supported by React to create interactable components.
- The second challenge was to learn how to get or send data to/from the database that was usefull for the front-end, that was however much simpler than it could have been thanks to the efficient api.
- Finally, doing the chat feature was the last challenge as it required SSE to handle the connection on top of everything, which was also new to me.

### Malko (Mabaran) — Map Generation

- Development of the semi-procedural map generation system.
- Implementation of map generation logic.
- Work on procedural variation and coherent map construction.
- Integration of generated map elements into the game.

**Challenges and solutions:**

- Learning TypeScript, this was my first time using the language. I used its type system to define the map structures clearly and catch errors early.
- Guaranteeing playable map, constrained platform placement according to the character's maximum jump height and distance, so that a path exists from the start to the finish.
- Connecting segment, Adjacent segments could produce blocked passages or impossible transitions. We defined connection rules so that each segment's exit is compatible with the next segment's entry.
- Integrating the map into the game: The generated data had to match what the game uses for rendering and collisions. We defined a shared map format used by both the generator and the game.
