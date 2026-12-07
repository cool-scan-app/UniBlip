# API

## Architecture

The backend of UniBlip uses a layered architecture. It is divided into controllers, services and repositories. The controller handles the HTTP-requests and maps URLs to functions, calls the corresponding service and turns the result into a response. The service handles the business logic of the application. It calls and combines data from one or more repositories. The repository queries the database and passes the result up to the calling service.

## Database
The server has a database connection to a postgresql database that has to be set up locally for development. 
The server uses [Prisma ORM](https://www.prisma.io/docs) for database connections and database migrations. 
See [`ERD.md`](ERD.md) for the entity relationship diagram of the database. 

01. If you haven't run `npm install` in the root of the project yet, start with that.
02. install `postgresql 18` on your machine.
03. run postgresql as the postgres user to create a new user
04. Create the user and the database with the sql commands (replace `myuser`, `mypassword` and `mydb` with the username, password and name of the database you want to create):
```sql
CREATE ROLE myuser WITH LOGIN PASSWORD "mypassword";
CREATE DATABASE mydb OWNER myuser;
```
05. create `.env` in the api folder.
06. add the following to the file and change `myuser`, `mypassword` and `mydb` to the user, password and database you created in step 3:
```env
DATABASE_URL="postgresql://myuser:mypassword@localhost:5432/mydb"
```
07. Run the following command to create the tables in the database
```bash
npm run contract:emit       # Update contract.json and contract.d.ts
npx prisma db init          # Create tables in the database
npm run migrate:status      # Show migration status
```
The tables will now appear in the database and the last command will show the status and history of the migrations.

08. run the script `db_script.ts` to insert dummy users to the database.
```bash
npx tsx db_script.ts
```
The users spcecified in the script are visible in the database. If you start the server and make a GET request to [`localhost:8000/api/v1/team`](http://localhost:8000/api/v1/team), the development team will be returned as a list of users. Or you can find individual team members with their id by making a GET request to `localhost:8000/api/v1/team/:id` where you replace `:id` with the id of the team member.

### Database migrations

#### Apply migrations to database
Say a developer on your team has pushed database migrations to your repository. Run 
```bash
npm run migrate:status
```
to see which contract state your database is at (`@db`) and which state the contract is pointing at (`@contract`). If there are new migrations not yet in your database you will see something like 
```bash
3 pending — run `prisma db migrate --to ce85edc05004`
```
in the output of the previous command and a graph of the migration history. Pending migrations are marked with `⧗ pending` To apply the new migrations to your database, just run 
```bash
npm run migrate:apply
```


#### Creating migrations

To make changes to the database model, edit [`contract.prisma`](./src/prisma/contract.prisma) in `src/prisma/`. Regenerate `contract.d.ts` and `contract.json` with the command:
```bash
npm run contract:emit
```
Then plan a migration and name it with the command:
```bash
npm run migrate:plan <migration_name>
```
This command compares the new contract with the latest applied to the database and writes the difference to a folder named with the date, time and migration name in `migrations/app/`

To apply the migration to the database, run the command:
```bash
npm run migrate:apply
```
The command runs all the migrations that are not yet applied to the database. 

## Start the server

To start the development server (from api-folder):
```bash
npm run dev
```
or if you are in the root of the project:
```bash
npm run api-dev
```
then open
```text
http://localhost:8000/api/v1
```
Server endpoints:
| endpoint | method | description |
| :--------: | :------: | ----------- |
| `/health/live` | GET | liveness probe |
| `/health/ready` | GET | readiness probe |


Application endpoints (preceeded by`/api/v1`):
| endpoint | method | description |
| :-------- | :------: | :----------- |
| `/` | GET | root of application |
| `/team` | GET | Dummy endpoint for showing dev team |
| `/team/:id` | GET | Dummy endpoint for showing a individual dev team member by their id |
| `/stores` | GET | returns a list of stores in json format: `{ "id": string, "name": string, "latitude": float, "longitude": float }`  |
| `/stores/:storeId` | GET | returns a single store with given id in json: `{ "id": string, "name": string, "latitude": float, "longitude": float }` |
| `/stores/name/:storeName` | GET | returns a single store with given name in json: `{ "id": string, "name": string, "latitude": float, "longitude": float }` |
| `/stores-addresses` | GET | returns a list of stores in json format that includes the physical address of the store: `{"id": string, "name": string, "street": string, "streetNr": string, "city": string,"postalCode": string}` |
| `/stores/:storeId/address` | GET | returns a single store and its address with the give store id in json format: `{"id":"b3e3b1be-7683-4734-b3ae-e771c6c1ae87","name":"Café Arken","latitude":60.45676867595919,"longitude":22.2790709899629,"street":"Tehtaankatu","streetNr":"2","city":"Turku","postalCode":"20500"}` |
| `/stores/:storeId/products/barcode/:barcode` | GET | returns a single product with its id, barcode, name, store id and price in json format: `{"id":"1af844d0-09e2-4eec-93e6-0f68e0fafde9","storeId":"0bbabb01-5953-4190-b907-1f15defa52c0","barcode":"6420256013625","name":"Original","brand":"Mynthon","price_in_cents":299}` |




## Requirements?
- Should a cart be created when a store is selected or upon first product addition to cart? Probably the latter. Or maybe when the store has been selected and the scanner has been opened?
- The product should be added to the cart on the same request if product barcode look up is successful. With above req it should probably also create the cart if it is the first scan.
- Look at prisma transactions and creating a record and it's related records.