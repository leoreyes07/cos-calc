import { supabase } from '../lib/supabase';

function mapIngredientFromDb(row) {
    return {
        id: row.id,
        name: row.name,
        purchasePrice: Number(row.purchase_price),
        purchaseQty: Number(row.purchase_qty),
        purchaseUnit: row.purchase_unit,
    };
}

function mapDishFromDb(row) {
    return {
        id: row.id,
        name: row.name,
        salePrice: row.sale_price !== null ? Number(row.sale_price) : null,
        items: (row.dish_items || []).map((item) => ({
            ingredientId: item.ingredient_id,
            quantity: Number(item.quantity),
        })),
    };
}

export async function fetchIngredients() {
    const { data, error } = await supabase
        .from('ingredients')
        .select('id, name, purchase_price, purchase_qty, purchase_unit, created_at')
        .order('created_at', { ascending: false });

    if (error) throw error;
    return data.map(mapIngredientFromDb);
}

export async function createIngredient(ing) {
    const { data, error } = await supabase
        .from('ingredients')
        .insert({
            name: ing.name,
            purchase_price: ing.purchasePrice,
            purchase_qty: ing.purchaseQty,
            purchase_unit: ing.purchaseUnit,
        })
        .select('id, name, purchase_price, purchase_qty, purchase_unit')
        .single();

    if (error) throw error;
    return mapIngredientFromDb(data);
}

export async function updateIngredientInDb(ing) {
    const { data, error } = await supabase
        .from('ingredients')
        .update({
            name: ing.name,
            purchase_price: ing.purchasePrice,
            purchase_qty: ing.purchaseQty,
            purchase_unit: ing.purchaseUnit,
        })
        .eq('id', ing.id)
        .select('id, name, purchase_price, purchase_qty, purchase_unit')
        .single();

    if (error) throw error;
    return mapIngredientFromDb(data);
}

export async function deleteIngredientFromDb(id) {
    const { error } = await supabase.from('ingredients').delete().eq('id', id);
    if (error) throw error;
}

export async function fetchDishes() {
    const { data, error } = await supabase
        .from('dishes')
        .select('id, name, sale_price, created_at, dish_items(ingredient_id, quantity)')
        .order('created_at', { ascending: false });

    if (error) throw error;
    return data.map(mapDishFromDb);
}

export async function createDish(dish) {
    const { data: createdDish, error: dishError } = await supabase
        .from('dishes')
        .insert({
            name: dish.name,
            sale_price: dish.salePrice ?? null,
        })
        .select('id, name, sale_price')
        .single();

    if (dishError) throw dishError;

    const itemRows = dish.items.map((item) => ({
        dish_id: createdDish.id,
        ingredient_id: item.ingredientId,
        quantity: item.quantity,
    }));

    const { error: itemsError } = await supabase.from('dish_items').insert(itemRows);
    if (itemsError) {
        await supabase.from('dishes').delete().eq('id', createdDish.id);
        throw itemsError;
    }

    return mapDishFromDb({ ...createdDish, dish_items: itemRows });
}

export async function updateDishSalePriceInDb(id, salePrice) {
    const { data, error } = await supabase
        .from('dishes')
        .update({ sale_price: salePrice ?? null })
        .eq('id', id)
        .select('id, name, sale_price, dish_items(ingredient_id, quantity)')
        .single();

    if (error) throw error;
    return mapDishFromDb(data);
}

export async function deleteDishFromDb(id) {
    const { error } = await supabase.from('dishes').delete().eq('id', id);
    if (error) throw error;
}