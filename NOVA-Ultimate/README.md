# NOVA — E-commerce inventory and storefront

**Problem:** Small retailers need a simple way to publish products and manage inventory without overselling. **Audience:** Small shop owners and their customers. **Solution:** A responsive storefront and protected inventory manager with persistent products and categories, filtering, and an atomic stock rule.

## Deployment
Deploy the repository as one Node web service (e.g. Render). Build command: `npm run build`. Start command: `npm start`. Set MONGO_URI, JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD in the hosting environment, not in source code. Use a hosted MongoDB database accessible by the service. Express serves the built frontend, so no separate frontend deployment or CORS configuration is required. Do not set VITE_API_URL for same-origin deployment. Verify the live URL and `/api/health`. Hosting and database setup must be completed by the owner.

## Stack
React, Vite, React Router, Axios, Lucide, Express, MongoDB, Mongoose, dotenv. Product references Category by ObjectId. JWT authentication and admin role protect CRUD writes; demo purchases store orders but do not process real payments. Authenticated demo purchase reduces stock atomically; negative stock and overselling are rejected. Category deletion is blocked while products refer to it.

## REST API
All paths below are relative to `/api`. JSON requests use Content-Type: application/json. Admin writes require `Authorization: Bearer TOKEN`. Register or log in via POST `/auth/register` or `/auth/login` with email and password.

| Method | Path | Purpose |
|---|---|---|
| GET | /health | Connection status |
| GET | /categories | List categories |
| POST | /categories | Create category (name) |
| PUT | /categories/:id | Rename category |
| DELETE | /categories/:id | Delete unused category |
| GET | /products?search=phone&category=ID | List/filter products |
| GET | /products/:id | Product details |
| POST | /products | Create product |
| PUT | /products/:id | Edit product |
| DELETE | /products/:id | Delete product |
| POST | /products/:id/purchase | Demo purchase ({quantity:1}) |

Product body: `{ "name":"Desk lamp", "price":49.99, "stock":10, "category":"CATEGORY_OBJECT_ID", "description":"Warm light", "image":"" }`.
Responses: 200 success, 201 created, 400 invalid input, 401 invalid token, 404 missing record, 409 duplicate/conflict or insufficient stock, 500 server error. Errors use `{ "error": "message" }`.

## Demo checklist
- Create a category and product in Manage; edit and delete them.
- Search/filter on Discover; refresh to verify persistence.
- Purchase an item; stock decreases. Sold-out items cannot be bought; API returns 409 if requested quantity exceeds stock.
- Try negative stock and invalid token; observe validation.
- Test narrow mobile view, loading and empty states.

## Limitations
Demo only: no real payments. Cart supports one unit per product and individual demo checkout. Production requires rate limiting and transaction workflows. Demo photos depend on external image hosting.

## V3 quick start
Extract the ZIP. In backend/.env set MONGO_URI to a connection string targeting a NEW database such as nova_v3 (use a fresh database to avoid old admin account conflicts). Double-click start.bat. The script creates random JWT and admin secrets in backend/.env, installs both packages, builds React, and starts Express at http://localhost:5000. Read ADMIN_PASSWORD from your local .env; admin email is admin@nova.com. Do not publish the generated .env. If the browser opens before the server is ready, refresh once the API ready message appears. Node.js and internet access are required. The language selector translates main navigation and selected storefront/contact text; admin and some secondary text remain English. 

Additional API endpoints: POST /api/contact (public name, email, message); GET /api/contact, PATCH /api/contact/:id, DELETE /api/contact/:id (admin); GET /api/orders (authenticated user's demo purchase history). Purchase stores an order with a stock update and compensating rollback on a write failure, not a full database transaction. All checkout is simulated. Contact messages are stored in MongoDB, not emailed. No real payment or fulfillment. For deployment set the generated JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD and MONGO_URI as hosting environment variables. Do not commit .env.

## Flagship edition
Includes automatic hero slides, scrollable product rails, collection routes, journal, local wishlist, and responsive editorial layout. Some content remains English; external images and fonts require internet. Demo checkout only. Run start.bat from the root after setting MONGO_URI in backend/.env; open localhost:5000 after the ready message. Use a new database name for fresh demo inventory. The admin password is generated for a new database; existing admin credentials are not overwritten.

## Ultimate edition — current checkout behavior (supersedes earlier demo limitations)
First-time visitors see an animated welcome page with signup, login and guest browsing. Customers can register, sign in and place multi-item orders with shipping details and standard/express options. Checkout updates inventory and creates an order in a MongoDB transaction (requires Atlas or another replica set). No payment or real carrier integration is included. The admin fulfillment dashboard advances orders through confirmed, packed, shipped and delivered. Customers see their own tracking history, refreshed every 15 seconds. Shipping statuses are manually managed by the store. Use a fresh database, e.g. `nova_ultimate`, to avoid legacy orders or admin credentials.

| Method | Path | Purpose |
|---|---|---|
| POST | /api/orders | Customer checkout: items [{product,quantity}], shipping {name,address,city,postal,country,method} |
| GET | /api/orders | Customer's own orders |
| GET | /api/admin/orders | Admin fulfillment list |
| PATCH | /api/admin/orders/:id | Admin advances status to the next stage |

Demo walkthrough: register a customer, add items to cart, enter fictional shipping details, confirm, open order tracking, then sign in as admin to update fulfillment. Verify the customer sees the new status and stock persists. Use fictional addresses and no real payment details in this public demo.
