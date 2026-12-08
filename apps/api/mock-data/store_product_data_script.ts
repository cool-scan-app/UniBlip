import { db } from '../src/prisma/db';
import { v4 as UUID } from 'uuid';

async function main() {
    const productsToAdd = [
        { id: UUID(), barcode: '6420256013625', name: 'Original | Sitruuna Hunaja', brand: 'Mynthon' },
        { id: UUID(), barcode: '6437005058516', name: '100 Kaura', brand: 'Vaasan' },
        { id: UUID(), barcode: '6420256015605', name: 'Professional | classic spearmint', brand: 'Jenkki' },
        { id: UUID(), barcode: '6409770080603', name: 'Siemen Rapeat | Kurpitsan-siemen & Pellava', brand: 'Rosten' },
        { id: UUID(), barcode: '6410405093134', name: 'Arrabbiata Pesto', brand: 'Pirkka' },
        { id: UUID(), barcode: '6418795100302', name: 'Sinappi | Väkevä', brand: 'Salosen Pimeäpullo' },
        { id: UUID(), barcode: '7311310031015', name: 'Taco Original', brand: 'Santa Maria' },
        { id: UUID(), barcode: '7310240650082', name: 'Tomaattiketchup | Vähemmän Suolaa ja Sokeria', brand: 'Felix' },
        { id: UUID(), barcode: '7311141100508', name: 'Manitoba Cream', brand: 'Finax' },
        { id: UUID(), barcode: '6420101145549', name: 'Tumma Paahto', brand: 'Kulta Katriina' },
        { id: UUID(), barcode: '6411200104599', name: 'Kahden Värin Täysjyvä Penne', brand: 'Torino' },
        { id: UUID(), barcode: '6415130118381', name: 'Appelsiini', brand: 'Mehukatti TRIP' },
        { id: UUID(), barcode: '7311311014574', name: 'Timjan', brand: 'Santa Maria' },
        { id: UUID(), barcode: '6414200230022', name: 'Matsoda', brand: 'Meira' },
        { id: UUID(), barcode: '6420256012673', name: 'Original | peppermint', brand: 'Jenkki' },
    ]

    const numberOfCreatedProducts = await db.orm.public.Product.createAndCount(productsToAdd, { onConflict: 'skip', conflictOn: ['barcode'] });

    console.log("Number of created products:", numberOfCreatedProducts);

    const products = await db.orm.public.Product.all();
    console.log("All products:", products);

    // Store ids are random UUIDs (see store_data_script.ts), so look the store up by name
    // instead of hard-coding an id that only exists in one developer's database.
    const stores = await db.orm.public.Store.all();
    const cittari = stores.find((store) => store.name === 'Citymarket Kupittaa');
    if (!cittari) {
        throw new Error('Store "Citymarket Kupittaa" not found. Run mock-data/store_data_script.ts first.');
    }

    // Prices per barcode; matched by barcode so the order of Product.all() doesn't matter.
    const pricesInCents: Record<string, number> = {
        '6420256013625': 299,
        '6437005058516': 349,
        '6420256015605': 249,
        '6409770080603': 449,
        '6410405093134': 279,
        '6418795100302': 149,
        '7311310031015': 399,
        '7310240650082': 219,
    };

    const storeBPricesInCents: Record<string, number> = {
        '7311141100508': 289,
        '6420101145549': 339,
        '6411200104599': 239,
        '6415130118381': 439,
        '7311311014574': 299,
        '6414200230022': 349,
        '6420256012673': 249,
    };

    const storeProductsToAdd = products
        .filter((product) => product.barcode in pricesInCents)
        .map((product) => ({ storeId: cittari.id, productId: product.id, priceInCents: pricesInCents[product.barcode] }));

    const storeA = stores.find((store) => store.name === 'Example Store A');
    const storeB = stores.find((store) => store.name === 'Example Store B');

    if (storeA && storeB) {
        const storeAProductsToAdd = products
            .filter((product) => product.barcode in pricesInCents)
            .map((product) => ({ storeId: storeA.id, productId: product.id, priceInCents: pricesInCents[product.barcode] }));

        const storeBProductsToAdd = products
            .filter((product) => product.barcode in storeBPricesInCents)
            .map((product) => ({ storeId: storeB.id, productId: product.id, priceInCents: storeBPricesInCents[product.barcode] }));

        storeProductsToAdd.push(...storeAProductsToAdd, ...storeBProductsToAdd);
    }


    const numberOfCreatedStoreProducts = await db.orm.public.StoreProduct.createAndCount(storeProductsToAdd, { onConflict: 'skip', conflictOn: ['storeId', 'productId'] });

    console.log("Number of created store products:", numberOfCreatedStoreProducts);

    const storeProducts = await db.orm.public.StoreProduct.all();
    console.log("All store products:", storeProducts);

    await db.close();
}

main().catch((error) => {
  	console.error(error);
  	process.exit(1);
});