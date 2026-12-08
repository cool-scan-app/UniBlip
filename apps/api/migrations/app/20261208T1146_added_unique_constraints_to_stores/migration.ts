#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5717aaf7f6a85eb8a56f8a2575013ed08ab0c8cf1f47ce6de0f46dc091d0ee86/contract';
import endContract from '../../snapshots/5717aaf7f6a85eb8a56f8a2575013ed08ab0c8cf1f47ce6de0f46dc091d0ee86/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a32c4e8e89dd71ee7116b7d8b7f82b73253a43fc811f22a3bc24b218ed02722e/contract';
import startContract from '../../snapshots/a32c4e8e89dd71ee7116b7d8b7f82b73253a43fc811f22a3bc24b218ed02722e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addUnique({
        schema: 'public',
        table: 'store_addresses',
        constraint: 'store_addresses_street_street_nr_city_postal_code_key',
        columns: ['street', 'street_nr', 'city', 'postal_code'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'stores',
        constraint: 'stores_name_latitude_longitude_key',
        columns: ['name', 'latitude', 'longitude'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
