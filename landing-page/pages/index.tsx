import { CalendarDays, Search, Star, Utensils } from 'lucide-react'
import Link from "next/link"

export default function LandingPage() {
  return (
    <div className="flex flex-col min-h-screen bg-white text-blue-900">
      <header className="px-4 lg:px-6 h-14 flex items-center bg-blue-800 text-white">
        <Link className="flex items-center justify-center" href="#">
          <div className="flex items-center">
            <Utensils className="h-6 w-6 mr-2" />
            <span className="font-bold">RightThisWay</span>
          </div>
        </Link>
        <nav className="ml-auto flex gap-4 sm:gap-6">
          <Link className="text-sm font-medium hover:underline underline-offset-4" href="#">
            How It Works
          </Link>
          <Link className="text-sm font-medium hover:underline underline-offset-4" href="#">
            Restaurants
          </Link>
          <Link className="text-sm font-medium hover:underline underline-offset-4" href="#">
            Pricing
          </Link>
          <Link className="text-sm font-medium hover:underline underline-offset-4" href="#">
            Contact
          </Link>
        </nav>
      </header>
      <main className="flex-1">
        <section className="w-full py-12 md:py-24 lg:py-32 xl:py-48 bg-blue-900 text-white">
          <div className="container px-4 md:px-6 mx-auto">
            <div className="flex flex-col items-center space-y-4 text-center">
              <div className="space-y-2">
                <h1 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl lg:text-6xl/none">
                  Your Personal RightThisWay
                </h1>
                <p className="mx-auto max-w-[700px] text-blue-100 md:text-xl">
                  Skip the wait. Get instant reservations at the hottest restaurants in New York City.
                </p>
              </div>
              <div className="w-full max-w-sm space-y-2">
                <form className="flex space-x-2">
                  <input
                    className="flex-1 px-3 py-2 bg-white text-blue-900 rounded-md"
                    placeholder="Search restaurants..."
                    type="text"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center"
                  >
                    <Search className="h-4 w-4 mr-2" />
                    Find
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>
        <section className="w-full py-12 md:py-24 lg:py-32 bg-blue-50">
          <div className="container px-4 md:px-6 mx-auto">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-5xl text-center mb-12 text-blue-900">How It Works</h2>
            <div className="grid gap-6 lg:grid-cols-3 lg:gap-12">
              <div className="flex flex-col items-center space-y-4 text-center">
                <Search className="h-10 w-10 mb-4 text-blue-600" />
                <h3 className="text-xl font-bold text-blue-800">Search</h3>
                <p className="text-blue-600">Find your perfect dining spot from our curated list of top NYC restaurants.</p>
              </div>
              <div className="flex flex-col items-center space-y-4 text-center">
                <CalendarDays className="h-10 w-10 mb-4 text-blue-600" />
                <h3 className="text-xl font-bold text-blue-800">Book</h3>
                <p className="text-blue-600">Select your preferred date and time, and we'll secure your reservation instantly.</p>
              </div>
              <div className="flex flex-col items-center space-y-4 text-center">
                <Utensils className="h-10 w-10 mb-4 text-blue-600" />
                <h3 className="text-xl font-bold text-blue-800">Dine</h3>
                <p className="text-blue-600">Enjoy your meal at some of the most sought-after tables in New York City.</p>
              </div>
            </div>
          </div>
        </section>
        <section className="w-full py-12 md:py-24 lg:py-32 bg-white">
          <div className="container px-4 md:px-6 mx-auto">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-5xl text-center mb-12 text-blue-900">Popular Restaurants</h2>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[
                { name: "Le Bernardin", cuisine: "French", rating: 4.9 },
                { name: "Eleven Madison Park", cuisine: "American", rating: 4.8 },
                { name: "Per Se", cuisine: "French", rating: 4.7 },
                { name: "Masa", cuisine: "Japanese", rating: 4.9 },
                { name: "Daniel", cuisine: "French", rating: 4.8 },
                { name: "The Modern", cuisine: "Contemporary", rating: 4.7 },
              ].map((restaurant) => (
                <div key={restaurant.name} className="bg-blue-50 rounded-lg shadow-md p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-blue-800">{restaurant.name}</h3>
                    <div className="flex items-center">
                      <Star className="h-4 w-4 fill-yellow-400 text-yellow-400 mr-1" />
                      <span className="text-sm text-blue-700">{restaurant.rating}</span>
                    </div>
                  </div>
                  <p className="text-blue-600 mt-2">{restaurant.cuisine}</p>
                  <button className="w-full mt-4 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                    Book Now
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="w-full py-12 md:py-24 lg:py-32 bg-blue-50">
          <div className="container px-4 md:px-6 mx-auto">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-5xl text-center mb-12 text-blue-900">What Our Clients Say</h2>
            <div className="grid gap-6 lg:grid-cols-3 lg:gap-12">
              {[
                {
                  name: "Sarah L.",
                  quote: "RightThisWay made my anniversary dinner unforgettable. They got us a table at Le Bernardin when it was fully booked everywhere else!",
                },
                {
                  name: "Michael R.",
                  quote: "I use this service for all my business dinners. It's reliable, fast, and always impresses my clients with the restaurant selections.",
                },
                {
                  name: "Emily T.",
                  quote: "As a foodie, I love trying new restaurants. This concierge service has introduced me to hidden gems I wouldn't have found on my own.",
                },
              ].map((testimonial, index) => (
                <div key={index} className="bg-white rounded-lg shadow-md p-6">
                  <p className="text-blue-600 mb-4">"{testimonial.quote}"</p>
                  <p className="font-semibold text-blue-800">{testimonial.name}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="w-full py-12 md:py-24 lg:py-32 bg-blue-900 text-white">
          <div className="container px-4 md:px-6 mx-auto">
            <div className="flex flex-col items-center space-y-4 text-center">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">
                  Ready to Dine at NYC's Finest?
                </h2>
                <p className="mx-auto max-w-[600px] text-blue-100 md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
                  Join now and get your first reservation fee-free!
                </p>
              </div>
              <button className="px-8 py-3 bg-white text-blue-900 rounded-md hover:bg-blue-100 font-semibold">
                Sign Up Now
              </button>
            </div>
          </div>
        </section>
      </main>
      <footer className="flex flex-col gap-2 sm:flex-row py-6 w-full shrink-0 items-center px-4 md:px-6 border-t border-blue-200 bg-blue-50">
        <p className="text-xs text-blue-500">© 2024 RightThisWay. All rights reserved.</p>
        <nav className="sm:ml-auto flex gap-4 sm:gap-6">
          <Link className="text-xs hover:underline underline-offset-4 text-blue-600" href="#">
            Terms of Service
          </Link>
          <Link className="text-xs hover:underline underline-offset-4 text-blue-600" href="#">
            Privacy
          </Link>
        </nav>
      </footer>
    </div>
  )
}