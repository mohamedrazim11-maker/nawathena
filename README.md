# Nawathena (නවාතැන)

### Sri Lankan Accommodation Discovery Platform

**Find a place that feels like home.**

Nawathena is a location-based accommodation discovery platform designed to help people across Sri Lanka find suitable places to stay.

Whether someone is looking for student boarding, a room near their workplace, an annex, an apartment, a house or a guest house, Nawathena aims to make the search easier.

## 🎯 Vision

To create a trusted nationwide platform where anyone can discover suitable accommodation based on location, budget, facilities and personal requirements.

## 🚩 Problem

Finding suitable accommodation in Sri Lanka can be difficult.

- Accommodation information is scattered across social media and different websites.
- People struggle to find places near universities, hospitals, workplaces and other important locations.
- Property availability and rental information may be outdated.
- Comparing accommodation prices and facilities takes time.
- People often need to contact multiple owners before finding a suitable place.

## 💡 Our Solution

Nawathena brings accommodation information into one platform.

Users can search for places based on their preferred location, accommodation type, rental budget and facilities.

Property owners can register and advertise their accommodation directly through the platform.

## 👥 Target Users

### Accommodation Seekers
- University and school students
- Working professionals
- Families
- Travellers and tourists
- People relocating to another area

### Property Owners
- Boarding house owners
- Room rental owners
- Annex and apartment owners
- House owners
- Hostel and guest house owners

## 🏠 Accommodation Categories

- Student boarding
- Working-person boarding
- Private rooms
- Shared rooms
- Annexes
- Apartments
- Houses
- Hostels
- Guest houses
- Short-term accommodation

## ⭐ Main Features

### Customer Features
- Browse accommodation without registration.
- Search by town and location.
- Filter by accommodation type and rental price.
- View property images and descriptions.
- Check available facilities.
- View property locations on a map.
- Search near universities, hospitals, workplaces and other landmarks.
- Save favourite properties.
- Contact property owners.

### Property Owner Features
- Register and log in.
- Create property listings.
- Upload multiple property images.
- Add rental prices and descriptions.
- Select accommodation types.
- Add facilities and property locations.
- Update property availability.
- Edit and manage listings.
- View customer inquiries.
- Manage subscriptions.

### Admin Features
- Manage customer and owner accounts.
- Review and approve property listings.
- Remove inappropriate listings.
- Manage subscriptions.
- Monitor platform activity.
- Handle reported properties.

### Creating the First Administrator

Administrators sign in at `/adminNawathen/login`; the protected dashboard is at
`/adminNawathen`. Regular accounts use `/login`, and regular sign-in endpoints
do not accept administrator accounts. To create the initial admin account,
configure the backend database and run migrations. Then from the `backend`
directory run:

```powershell
python -m app.scripts.create_admin
python -m app.scripts.configure_admin_credentials
```

The first command creates the administrator's database profile. The second
prompts for a username and strong password without echoing it, then saves the
username and bcrypt password hash to the git-ignored `backend/.env`. Restart the
backend after configuring credentials. The application does not ship with a
default administrator password.

## 💰 Business Model

Customers can browse and search for accommodation for free.

| Service | Price |
|---|---:|
| First three months | Free |
| Standard property listing | LKR 200/month |
| Featured listing | Future option |
| Premium promotion | Future option |

The standard subscription is charged per independently advertised property listing.

## 🛠️ Technology Stack

### Frontend
- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- Axios
- Leaflet

### Backend
- Python
- FastAPI
- SQLAlchemy
- Pydantic
- Alembic
- JWT Authentication

### Database
- PostgreSQL
- PostGIS

### Other Services
- Cloudinary – Property image storage
- OpenStreetMap – Map data
- Git and GitHub – Version control

## 📁 Project Structure

```text
nawathena/
├── frontend/
│   ├── public/
│   └── src/
│       ├── assets/
│       ├── components/
│       ├── pages/
│       ├── services/
│       ├── hooks/
│       ├── context/
│       ├── types/
│       ├── utils/
│       ├── layouts/
│       ├── routes/
│       ├── App.tsx
│       └── main.tsx
│
├── backend/
│   ├── app/
│   │   ├── core/
│   │   ├── database/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── routers/
│   │   ├── services/
│   │   ├── utils/
│   │   └── main.py
│   ├── alembic/
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
│
├── database/
│   ├── schema.sql
│   └── seed.sql
│
├── docs/
│   ├── API_DOCUMENTATION.md
│   └── DATABASE_DESIGN.md
│
├── .gitignore
└── README.md
```

## 🚀 Development Roadmap

- [ ] Project setup
- [ ] Database configuration
- [ ] User registration and authentication
- [ ] Property owner dashboard
- [ ] Property listing management
- [ ] Property image uploads
- [ ] Accommodation browsing
- [ ] Search and filtering
- [ ] Location-based map
- [ ] Customer favourites
- [ ] Customer inquiries
- [ ] Admin dashboard
- [ ] Subscription management
- [ ] Payment gateway integration
- [ ] Production deployment

## 🔐 Security

- Secure password hashing.
- JWT-based authentication.
- Role-based access control.
- Property ownership verification.
- Backend input validation.
- Protected API endpoints.
- Environment variables for secret credentials.

## 🌍 Future Vision

Nawathena aims to become a trusted accommodation discovery platform covering every district in Sri Lanka, connecting accommodation seekers with property owners through a simple and accessible digital experience.

---

**Project Name:** Nawathena (නවාතැන)  
**Category:** Web Application / Accommodation Marketplace  
**Initial Market:** Sri Lanka  
**Status:** Development
