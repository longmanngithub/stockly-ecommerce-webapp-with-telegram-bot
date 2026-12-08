<?php

namespace App\Models\Relations;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * HasMany relation where the child's foreign key column is stored as VARCHAR/TEXT
 * (e.g. polymorphic activities.res_id) while the parent's primary key is an integer/bigint.
 * Forces string parameter bindings so strict PostgreSQL does not reject varchar = integer.
 */
class StringForeignKeyHasMany extends HasMany
{
    public function getParentKey(): ?string
    {
        $key = parent::getParentKey();

        return $key === null ? null : (string) $key;
    }

    protected function getKeys(array $models, $key = null): array
    {
        return array_values(array_map(
            static fn ($val) => $val === null ? null : (string) $val,
            parent::getKeys($models, $key)
        ));
    }

    protected function whereInMethod(Model $model, $key): string
    {
        return 'whereIn';
    }
}
