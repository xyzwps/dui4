use std::cell::{Cell, RefCell};
use std::rc::Rc;

thread_local! {
    static DIRTY_HOOK: RefCell<Option<Rc<Cell<bool>>>> = const { RefCell::new(None) };
}

pub(crate) fn install_dirty_hook(flag: Rc<Cell<bool>>) {
    DIRTY_HOOK.with(|h| *h.borrow_mut() = Some(flag));
}

pub(crate) fn clear_dirty_hook(flag: &Rc<Cell<bool>>) {
    DIRTY_HOOK.with(|h| {
        let mut slot = h.borrow_mut();
        if slot.as_ref().is_some_and(|cur| Rc::ptr_eq(cur, flag)) {
            *slot = None;
        }
    });
}

fn notify() {
    DIRTY_HOOK.with(|h| {
        if let Some(flag) = h.borrow().as_ref() {
            flag.set(true);
        }
    });
}

/// Component state. Writing marks the current Runtime dirty; the next frame re-runs the component tree and reconciles the node tree.
pub struct Signal<T> {
    inner: Rc<RefCell<T>>,
}

impl<T> Clone for Signal<T> {
    fn clone(&self) -> Self {
        Self {
            inner: Rc::clone(&self.inner),
        }
    }
}

impl<T> Signal<T> {
    pub fn new(value: T) -> Self {
        Self {
            inner: Rc::new(RefCell::new(value)),
        }
    }

    pub fn get(&self) -> T
    where
        T: Clone,
    {
        self.inner.borrow().clone()
    }

    pub fn set(&self, value: T) {
        {
            *self.inner.borrow_mut() = value;
        }
        notify();
    }

    pub fn update(&self, f: impl FnOnce(&mut T)) {
        {
            let mut v = self.inner.borrow_mut();
            f(&mut v);
        }
        notify();
    }
}
