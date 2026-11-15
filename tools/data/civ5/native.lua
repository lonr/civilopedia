-- Minimal engine bridge for the shipped Civilopedia's list population.
local function noop() end
local function identity(key) return key end
local control = setmetatable({
    GetSize = function() return { x = 0, y = 0 } end,
}, { __index = function() return noop end })

Controls = setmetatable({}, { __index = function() return control end })
Events = setmetatable({}, { __index = function() return { Add = noop } end })
ContextPtr = control
TTManager = control
Mouse = { eLClick = 1 }
UIManager = { GetScreenSizeVal = function() return 1920, 1080 end }
InstanceManager = { new = function() return control end }
Vector2 = function(x, y) return { x = x, y = y } end
Locale = {
    ConvertTextKey = identity,
    Lookup = identity,
    ToLower = string.lower,
    Compare = function(a, b)
        if a == b then return 0 end
        if a < b then return -1 end
        return 1
    end,
}

local function iterator(rows)
    local index = 0
    return function()
        index = index + 1
        return rows[index]
    end
end

GameInfo = setmetatable({}, { __index = function(tables, name)
    local list, indexed = read_table(name)
    -- A GameInfo table indexes by database ID, including when it starts at 0.
    -- Lua 5.1 ignores __len for tables, so keep the length in a proxy.
    local proxy = newproxy(true)
    local meta = getmetatable(proxy)
    meta.__len = function() return #list end
    meta.__index = function(_, key) return indexed[key] end
    meta.__call = function(_, condition)
        return iterator(condition and query_table(name, condition) or list)
    end
    tables[name] = proxy
    return proxy
end })

DB = {
    Query = function(sql, ...) return iterator(read_query(sql, ...)) end,
    CreateQuery = function(sql)
        return function(...) return iterator(read_query(sql, ...)) end
    end,
}

function table.count(values)
    local count = 0
    for _ in pairs(values) do count = count + 1 end
    return count
end
