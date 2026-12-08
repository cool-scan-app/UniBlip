import { db } from '../src/prisma/db';
import { v4 as UUID } from 'uuid';

async function main() {

    const storeAddressesToAdd = [
        { id: UUID(), street: 'Uudenmaantie', streetNr: '17', city: 'Turku', postalCode: '20700' }, // Citymarket Kupittaa
        { id: UUID(), street: 'Itäniityntie', streetNr: '15', city: 'Raisio', postalCode: '21280' }, // IKEA Raisio
        { id: UUID(), street: 'Tehtaankatu', streetNr: '2', city: 'Turku', postalCode: '20500' }, // Café Arken
        { id: UUID(), street: 'Kauppakatu', streetNr: '10', city: 'Turku', postalCode: '20100' }, // Example Store A
        { id: UUID(), street: 'Aurakatu', streetNr: '5', city: 'Turku', postalCode: '20100' }, // Example Store B
        { id: UUID(), street: 'Linnankatu', streetNr: '3', city: 'Turku', postalCode: '20100' }, // Example Store C
    ];

    const createdStoreAddresses = await db.orm.public.StoreAddress.createAndCount(storeAddressesToAdd, { onConflict: 'skip', conflictOn: ['street', 'streetNr', 'city', 'postalCode'] });
    console.log("Number of created store addresses:", createdStoreAddresses);

    const storeAddresses = await db.orm.public.StoreAddress.all();
    console.log("All store addresses:", storeAddresses);

    const cittariAddressId = storeAddressesToAdd[0].id;
    const ikeaAddressId = storeAddressesToAdd[1].id;
    const arkenAddressId = storeAddressesToAdd[2].id;
    const exampleStoreAAddressId = storeAddressesToAdd[3].id;
    const exampleStoreBAddressId = storeAddressesToAdd[4].id;
    const exampleStoreCAddressId = storeAddressesToAdd[5].id;

    const storesToAdd = [
        { id: UUID(), name: 'Citymarket Kupittaa', addressId: cittariAddressId, latitude: 60.4417566, longitude: 22.2862651 },
        { id: UUID(), name: 'IKEA Raisio', addressId: ikeaAddressId, latitude: 60.494487898100616, longitude: 22.2290341894674 },
        { id: UUID(), name: 'Café Arken', addressId: arkenAddressId, latitude: 60.45676867595919, longitude: 22.2790709899629 },
        { id: UUID(), name: 'Example Store A', addressId: exampleStoreAAddressId, latitude: 60.45, longitude: 22.25 },
        { id: UUID(), name: 'Example Store B', addressId: exampleStoreBAddressId, latitude: 60.46, longitude: 22.26 },
        { id: UUID(), name: 'Example Store C', addressId: exampleStoreCAddressId, latitude: 60.47, longitude: 22.27 },
    ];

    const numberOfCreatedStores = await db.orm.public.Store.createAndCount(storesToAdd, { onConflict: 'skip', conflictOn: ['name', 'latitude', 'longitude'] });
    console.log("Number of created stores:", numberOfCreatedStores);

    const stores = await db.orm.public.Store.all();
    console.log("All stores:", stores);

    await db.close();
}

main().catch((error) => {
  	console.error(error);
  	process.exit(1);
});