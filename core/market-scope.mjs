// Owner-defined commercial geography; no nationality or user-origin restriction. Historical references retained.
export const MARKET_COUNTRIES=Object.freeze(["AD","AT","AU","BE","BG","BR","CA","CH","CY","CZ","DE","DK","EE","ES","FI","FR","GB","GR","HR","HU","IE","IL","IS","IT","LI","LT","LU","LV","MC","MT","MX","NL","NO","NZ","PL","PT","RO","SE","SI","SK","SM","US","VA"]);
export const MARKET_LANGUAGES=Object.freeze(["fr","en","it","es","pt","de","nl","pl","el","he","sv","ro","cs","sk","da","fi","nb","is","hu","bg","hr","sl","et","lv","lt","ca","mt","ga","lb","rm"]);
export const MARKET_CURRENCIES=Object.freeze(["AUD","BRL","CAD","CHF","CZK","DKK","EUR","GBP","HUF","ILS","ISK","MXN","NOK","NZD","PLN","RON","SEK","USD"]);
export const marketAllowed=country=>MARKET_COUNTRIES.includes(country);
export const marketSQL=MARKET_COUNTRIES.map(c=>"'"+c+"'").join(",");
