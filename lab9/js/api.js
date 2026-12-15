/* exported dishes, loadDishes, apiRequest */
// Работа с API.
// Описание API лежит в api.json, из него берём путь к списку блюд.
// Сам список блюд лежит в labs/api/dishes.json рядом со страницей.
// Запросы к заказам сначала идут на сервер курса; если он недоступен
// (нет сети, просрочен сертификат), заказы хранятся в localStorage браузера
// отдельно для каждого ключа. Тот же ключ хранилища использует lab8,
// поэтому оформленные там заказы видны на странице «Заказы».

const API_DESCRIPTION_URL = 'api.json';

// Сервер курса.
const API_BASE = 'https://edu.std-900.ist.mospolytech.ru/labs/api';

// Папка с картинками блюд (относительно страницы).
const IMAGE_FOLDER = '../images/menu/';

// Персональный ключ (UUIDv4). По нему заказы одного пользователя
// отделяются от заказов другого.
const API_KEY = '3291ead0-f0fc-4b93-b767-ae2f1e2256eb';

const ORDERS_STORAGE_KEY = `food-construct-orders-${API_KEY}`;

const DISH_ID_FIELDS = ['soup_id', 'main_course_id', 'salad_id', 'drink_id', 'dessert_id'];
const EDITABLE_FIELDS = ['full_name', 'email', 'phone', 'delivery_address', 'delivery_type',
    'delivery_time', 'comment'];

// Сюда попадают блюда после загрузки.
let dishes = [];

let apiDescription = null;

async function readJson(url) {
    let response;

    try {
        response = await fetch(url);
    } catch {
        throw new Error('Не удалось связаться с сервером. Проверьте подключение к интернету.');
    }

    if (!response.ok) {
        throw new Error(`Ошибка загрузки ${url}: ${response.status}`);
    }

    return response.json();
}

async function getApiDescription() {
    if (!apiDescription) {
        apiDescription = await readJson(API_DESCRIPTION_URL);
    }
    return apiDescription;
}

async function loadDishes() {
    const api = await getApiDescription();

    // Ищем в описании API запрос, который отдаёт все блюда.
    const endpoint = api.endpoints.find(
        (item) => item.method === 'GET' && item.path.endsWith('/dishes')
    );

    if (!endpoint) {
        throw new Error('В api.json нет запроса для списка блюд');
    }

    // '/labs/api/dishes' -> 'labs/api/dishes.json' (путь внутри папки лабораторной).
    const data = await readJson(`${endpoint.path.slice(1)}.json`);

    if (!Array.isArray(data)) {
        throw new Error('Список блюд пришёл в неверном формате');
    }

    dishes = data.map((dish) => ({
        ...dish,
        image: IMAGE_FOLDER + dish.image
    }));

    return dishes;
}

// ---------- Локальное хранилище заказов ----------

function readOrders() {
    try {
        const orders = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY));
        return Array.isArray(orders) ? orders : [];
    } catch {
        return [];
    }
}

function writeOrders(orders) {
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
}

function findLocalOrder(orders, id) {
    const order = orders.find((item) => item.id === Number(id));
    if (!order) {
        throw new Error('Заказ не найден');
    }
    return order;
}

function toObject(body) {
    if (body instanceof FormData) {
        return Object.fromEntries(body.entries());
    }
    return { ...body };
}

// Проверка времени доставки: с 7:00 до 23:00, шаг 5 минут.
function checkDeliveryTime(time) {
    const match = /^(\d{2}):(\d{2})/.exec(time || '');
    if (!match) {
        return 'Укажите время доставки';
    }

    const minutes = Number(match[1]) * 60 + Number(match[2]);
    if (minutes < 7 * 60 || minutes > 23 * 60) {
        return 'Доставка возможна с 7:00 до 23:00';
    }
    if (minutes % 5 !== 0) {
        return 'Время доставки должно быть кратно 5 минутам';
    }

    return null;
}

// Общие проверки для создания и изменения заказа.
function checkOrderFields(order) {
    const required = ['full_name', 'email', 'phone', 'delivery_address', 'delivery_type'];
    if (required.some((field) => !String(order[field] || '').trim())) {
        throw new Error('Заполните все обязательные поля');
    }

    if (order.delivery_type === 'by_time') {
        const timeError = checkDeliveryTime(order.delivery_time);
        if (timeError) {
            throw new Error(timeError);
        }
    } else {
        order.delivery_time = null;
    }
}

// Создание заказа: проверяет данные и сохраняет заказ, как это делал бы сервер.
async function createLocalOrder(body) {
    const api = await getApiDescription();
    const data = toObject(body);
    const orders = readOrders();

    if (orders.length >= api.limits.max_orders_per_user) {
        throw new Error(`Нельзя создать больше ${api.limits.max_orders_per_user} заказов`);
    }

    checkOrderFields(data);

    if (dishes.length === 0) {
        await loadDishes();
    }

    DISH_ID_FIELDS.forEach((field) => {
        if (data[field] === undefined || data[field] === '') {
            data[field] = null;
            return;
        }

        data[field] = Number(data[field]);
        if (!dishes.some((dish) => dish.id === data[field])) {
            throw new Error('В заказе есть несуществующее блюдо');
        }
    });

    const order = {
        ...data,
        id: orders.reduce((max, item) => Math.max(max, item.id), 0) + 1,
        subscribe: data.subscribe === '1' ? 1 : 0,
        created_at: new Date().toISOString()
    };

    orders.push(order);
    writeOrders(orders);

    return order;
}

// Изменение заказа: можно передать только изменившиеся поля.
function updateLocalOrder(id, body) {
    const orders = readOrders();
    const order = findLocalOrder(orders, id);
    const data = toObject(body);
    const updated = { ...order };

    EDITABLE_FIELDS.forEach((field) => {
        if (data[field] !== undefined) {
            updated[field] = data[field];
        }
    });

    checkOrderFields(updated);

    orders[orders.indexOf(order)] = updated;
    writeOrders(orders);

    return updated;
}

function deleteLocalOrder(id) {
    const orders = readOrders();
    const order = findLocalOrder(orders, id);
    writeOrders(orders.filter((item) => item !== order));
    return { id: order.id };
}

// Тот же запрос, но без сервера: выполняется над заказами в localStorage.
function localRequest(path, method, body) {
    const match = /^\/orders(?:\/(\d+))?$/.exec(path);
    const id = match && match[1];

    if (match && !id && method === 'GET') {
        return readOrders();
    }
    if (match && !id && method === 'POST') {
        return createLocalOrder(body);
    }
    if (id && method === 'GET') {
        return findLocalOrder(readOrders(), id);
    }
    if (id && method === 'PUT') {
        return updateLocalOrder(id, body);
    }
    if (id && method === 'DELETE') {
        return deleteLocalOrder(id);
    }

    throw new Error(`Запрос ${method} ${path} не поддерживается`);
}

// ---------- Запросы ----------

// Выполняет запрос к API и возвращает ответ в виде объекта.
// Если что-то пошло не так, выбрасывает ошибку с понятным текстом.
async function apiRequest(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();

    if (path === '/dishes' && method === 'GET') {
        return loadDishes();
    }

    const url = `${API_BASE}${path}?api_key=${API_KEY}`;
    let response;

    try {
        response = await fetch(url, options);
    } catch (error) {
        console.warn('Сервер API недоступен, используются заказы из localStorage.', error);
        return localRequest(path, method, options.body);
    }

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    if (!response.ok || (data && data.error)) {
        const message = data && data.error ? data.error : `Ошибка сервера (код ${response.status})`;
        throw new Error(message);
    }

    return data;
}
